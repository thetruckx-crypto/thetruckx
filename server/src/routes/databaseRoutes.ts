import { Router, Request, Response } from 'express';
import { supabase } from '../supabase';
import { authenticateAdmin } from '../middleware/auth';
import { parsePaginationParams, sendPaginatedResponse } from '../utils/pagination';

/**
 * Creates the modular /api/database/* router with consistent admin auth and optional pagination.
 */
export function createDatabaseRouter(ensureAdminAuth: () => Promise<void>) {
  const router = Router();

  router.get('/api/database/clients', authenticateAdmin, async (req: Request, res: Response) => {
    const pagination = parsePaginationParams(req.query);
    const { data, error } = await supabase.from('client_companies').select('*, client_users(*)');
    if (error) return res.status(500).json({ error: error.message });
    return sendPaginatedResponse(res, data || [], pagination);
  });

  router.get('/api/database/vendors', authenticateAdmin, async (req: Request, res: Response) => {
    try {
      const pagination = parsePaginationParams(req.query);
      const { data, error } = await supabase
        .from('vendor_companies')
        .select('*, vendor_users(*), drivers(*), vendor_vehicle_links(vehicle:vehicles(*))');
      if (error) throw error;
      return sendPaginatedResponse(res, data || [], pagination);
    } catch (err: any) {
      console.error('Backend /api/database/vendors error:', err?.message);
      return res.status(500).json({ error: err?.message || 'Failed to load vendors' });
    }
  });

  router.get('/api/database/vehicles', authenticateAdmin, async (req: Request, res: Response) => {
    const pagination = parsePaginationParams(req.query);
    const { data, error } = await supabase.from('vehicles').select('*');
    if (error) return res.status(500).json({ error: error.message });
    return sendPaginatedResponse(res, data || [], pagination);
  });

  router.get('/api/database/requirements', authenticateAdmin, async (req: Request, res: Response) => {
    try {
      const pagination = parsePaginationParams(req.query);
      const { data: reqs, error: rErr } = await supabase
        .from('requirements')
        .select('*')
        .order('created_at', { ascending: false });

      if (rErr) throw rErr;

      const { data: companies } = await supabase
        .from('client_companies')
        .select('id, client_code, company_name, registered_address, city, pincode, gstin, pan');

      const companyMap = new Map((companies || []).map((c: any) => [c.id, c]));

      const enriched = (reqs || []).map((r: any) => {
        const comp = companyMap.get(r.client_id || r.client_company_id) || null;
        return {
          ...r,
          client_companies: comp,
          client_company: comp,
        };
      });

      return sendPaginatedResponse(res, enriched, pagination);
    } catch (err: any) {
      console.error('Backend /api/database/requirements error:', err?.message);
      return res.status(500).json({ error: err?.message || 'Failed to load requirements' });
    }
  });

  router.get('/api/database/vendor-quotations', authenticateAdmin, async (req: Request, res: Response) => {
    try {
      const pagination = parsePaginationParams(req.query);
      const { data, error } = await supabase
        .from('vendor_quotations')
        .select(`
          id, quoted_rate, version, is_locked, submitted_at, vehicle_id, driver_id, vendor_request_id,
          vendor_requests(
            id, requirement_id, vendor_id, status, deadline_at,
            vendor_companies(id, vendor_name, vendor_code, address, status),
            requirements(id, requirement_code, pickup_address, destination_address, vehicle_type, required_capacity_mt, client_id, client_companies(id, company_name))
          ),
          vehicles(id, registration_number, vehicle_type, rated_capacity_mt),
          drivers(id, full_name, mobile, licence_number)
        `)
        .order('submitted_at', { ascending: false });

      if (error) throw error;
      return sendPaginatedResponse(res, data || [], pagination);
    } catch (err: any) {
      console.error('Backend /api/database/vendor-quotations error:', err?.message);
      return res.status(500).json({ error: err?.message || 'Failed to load vendor quotations' });
    }
  });

  router.get('/api/database/client-quotes', authenticateAdmin, async (req: Request, res: Response) => {
    try {
      const pagination = parsePaginationParams(req.query);
      const { data, error } = await supabase
        .from('client_quotes')
        .select(`
          *,
          requirement:requirements(
            *,
            client_company:client_companies(
              id,
              company_name,
              client_code,
              company_phone,
              company_email,
              city,
              state
            )
          )
        `)
        .order('created_at', { ascending: false });

      if (error) throw error;
      return sendPaginatedResponse(res, data || [], pagination);
    } catch (err: any) {
      console.error('Backend /api/database/client-quotes error:', err?.message);
      return res.status(500).json({ error: err?.message || 'Failed to load client quotes' });
    }
  });

  router.get('/api/database/bookings', authenticateAdmin, async (req: Request, res: Response) => {
    try {
      const pagination = parsePaginationParams(req.query);
      await ensureAdminAuth();
      const { data: bookingsData, error } = await supabase
        .from('bookings')
        .select('*')
        .order('confirmed_at', { ascending: false });

      if (error) throw error;
      if (!bookingsData || bookingsData.length === 0) {
        return sendPaginatedResponse(res, [], pagination);
      }

      const bookingIds = bookingsData.map((b: any) => b.id);
      const clientIds = [...new Set(bookingsData.map((b: any) => b.client_id).filter(Boolean))];
      const requirementIds = [...new Set(bookingsData.map((b: any) => b.requirement_id).filter(Boolean))];

      const [{ data: clients }, { data: requirements }, { data: trips }] = await Promise.all([
        clientIds.length > 0
          ? supabase.from('client_companies').select('id, company_name, client_code').in('id', clientIds)
          : Promise.resolve({ data: [] }),
        requirementIds.length > 0
          ? supabase.from('requirements').select('*').in('id', requirementIds)
          : Promise.resolve({ data: [] }),
        bookingIds.length > 0
          ? supabase
              .from('trips')
              .select('id, booking_id, trip_status, vehicle:vehicles(registration_number), driver:drivers(full_name)')
              .in('booking_id', bookingIds)
          : Promise.resolve({ data: [] }),
      ]);

      const clientMap = new Map((clients || []).map((c: any) => [c.id, c]));
      const requirementMap = new Map((requirements || []).map((r: any) => [r.id, r]));

      const buildFullAddr = (addr?: string, city?: string, state?: string, pin?: string) => {
        const base = (addr || '').trim();
        const lower = base.toLowerCase();
        const extras = [city, state, pin]
          .map((p) => (p ? String(p).trim() : ''))
          .filter((p) => p && !lower.includes(p.toLowerCase()));
        return [base, ...extras].filter(Boolean).join(', ');
      };

      const enriched = bookingsData.map((b: any) => {
        const client = clientMap.get(b.client_id);
        const reqRecord = requirementMap.get(b.requirement_id);
        const bookingTrips = (trips || []).filter((t: any) => t.booking_id === b.id);
        const completedTrips = bookingTrips.filter(
          (t: any) => t.trip_status === 'COMPLETED' || t.trip_status === 'DELIVERED'
        ).length;

        const originFull = buildFullAddr(
          reqRecord?.pickup_address || reqRecord?.origin,
          reqRecord?.pickup_city,
          reqRecord?.pickup_state,
          reqRecord?.pickup_pincode
        );
        const destFull = buildFullAddr(
          reqRecord?.destination_address || reqRecord?.destination,
          reqRecord?.destination_city,
          reqRecord?.destination_state,
          reqRecord?.destination_pincode
        );
        const firstVehicle = bookingTrips.find((t: any) => {
          const v = Array.isArray(t.vehicle) ? t.vehicle[0] : t.vehicle;
          return Boolean(v?.registration_number);
        });
        const firstDriver = bookingTrips.find((t: any) => {
          const d = Array.isArray(t.driver) ? t.driver[0] : t.driver;
          return Boolean(d?.full_name);
        });
        const vObj: any = firstVehicle
          ? Array.isArray(firstVehicle.vehicle)
            ? firstVehicle.vehicle[0]
            : firstVehicle.vehicle
          : null;
        const dObj: any = firstDriver
          ? Array.isArray(firstDriver.driver)
            ? firstDriver.driver[0]
            : firstDriver.driver
          : null;

        return {
          ...b,
          booking_reference:
            b.booking_code ||
            b.booking_reference ||
            (b.id.startsWith('TRUCKX-BK-') ? b.id : `TRUCKX-BK-${b.id}`),
          client_company_name: client?.company_name || 'Unlinked Client',
          client_code:
            client?.client_code ||
            (b.client_id ? `CLI-${String(b.client_id).replace(/-/g, '').slice(0, 6).toUpperCase()}` : '—'),
          origin: originFull || 'Origin Address Not Specified',
          destination: destFull || 'Destination Address Not Specified',
          origin_city: reqRecord?.pickup_city || originFull.split(',')[0]?.trim() || 'Origin Pending',
          destination_city: reqRecord?.destination_city || destFull.split(',')[0]?.trim() || 'Destination Pending',
          total_trips: bookingTrips.length,
          completed_trips: completedTrips,
          assigned_vehicle_number: vObj?.registration_number || 'Unassigned',
          assigned_driver_name: dObj?.full_name || 'Pending',
          payment_status: b.payment_status || 'Pending',
        };
      });

      return sendPaginatedResponse(res, enriched, pagination);
    } catch (err: any) {
      console.error('Backend /api/database/bookings error:', err?.message);
      return res.status(500).json({ error: err?.message || 'Failed to load bookings from database.' });
    }
  });

  return router;
}
