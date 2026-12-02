import { Router, Request, Response } from 'express';
import { supabase } from '../supabase';
import { authenticateAdmin } from '../middleware/auth';

export const DEFAULT_REGIONAL_HUBS = [
  { id: 'hub_ghy', name: 'Guwahati (Gateway Hub)', city: 'Guwahati', state: 'Assam', region: 'North East', status: 'ACTIVE', is_custom: false },
  { id: 'hub_slg', name: 'Siliguri (North Bengal Corridor)', city: 'Siliguri', state: 'West Bengal', region: 'East', status: 'ACTIVE', is_custom: false },
  { id: 'hub_ccu', name: 'Kolkata (Dankuni Port Hub)', city: 'Kolkata', state: 'West Bengal', region: 'East', status: 'ACTIVE', is_custom: false },
  { id: 'hub_del', name: 'Delhi / NCR Logistics Hub', city: 'Delhi', state: 'Delhi', region: 'North', status: 'ACTIVE', is_custom: false },
  { id: 'hub_bom', name: 'Mumbai / Bhiwandi Terminal', city: 'Mumbai', state: 'Maharashtra', region: 'West', status: 'ACTIVE', is_custom: false },
  { id: 'hub_hyd', name: 'Hyderabad Logistics Hub', city: 'Hyderabad', state: 'Telangana', region: 'South', status: 'ACTIVE', is_custom: false },
  { id: 'hub_agt', name: 'Agartala (Tripura Corridor)', city: 'Agartala', state: 'Tripura', region: 'North East', status: 'ACTIVE', is_custom: false },
  { id: 'hub_dmp', name: 'Dimapur (Nagaland Hub)', city: 'Dimapur', state: 'Nagaland', region: 'North East', status: 'ACTIVE', is_custom: false },
  { id: 'hub_shl', name: 'Shillong (Meghalaya Hub)', city: 'Shillong', state: 'Meghalaya', region: 'North East', status: 'ACTIVE', is_custom: false },
  { id: 'hub_maa', name: 'Chennai Logistics Hub', city: 'Chennai', state: 'Tamil Nadu', region: 'South', status: 'ACTIVE', is_custom: false },
  { id: 'hub_blr', name: 'Bengaluru Logistics Terminal', city: 'Bengaluru', state: 'Karnataka', region: 'South', status: 'ACTIVE', is_custom: false },
  { id: 'hub_amd', name: 'Ahmedabad Logistics Park', city: 'Ahmedabad', state: 'Gujarat', region: 'West', status: 'ACTIVE', is_custom: false },
  { id: 'hub_pat', name: 'Patna Freight Hub', city: 'Patna', state: 'Bihar', region: 'East', status: 'ACTIVE', is_custom: false },
  { id: 'hub_bbs', name: 'Bhubaneswar Logistics Hub', city: 'Bhubaneswar', state: 'Odisha', region: 'East', status: 'ACTIVE', is_custom: false },
  { id: 'hub_rpr', name: 'Raipur Logistics Terminal', city: 'Raipur', state: 'Chhattisgarh', region: 'Central', status: 'ACTIVE', is_custom: false },
  { id: 'hub_jpr', name: 'Jaipur Transport Hub', city: 'Jaipur', state: 'Rajasthan', region: 'North', status: 'ACTIVE', is_custom: false },
];

const REGIONAL_HUBS_TTL_MS = 5 * 60 * 1000;
let cachedRegionalHubs: { hubs: any[]; expiresAt: number } | null = null;

export const hubsRouter = Router();

hubsRouter.get('/api/regional-hubs', async (_req: Request, res: Response) => {
  const now = Date.now();
  if (cachedRegionalHubs && cachedRegionalHubs.expiresAt > now) {
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.json({ success: true, hubs: cachedRegionalHubs.hubs, cached: true });
  }

  try {
    const { data, error } = await supabase
      .from('regional_hubs')
      .select('*')
      .eq('status', 'ACTIVE')
      .order('is_custom', { ascending: true })
      .order('name', { ascending: true });

    if (!error && data && data.length > 0) {
      cachedRegionalHubs = { hubs: data, expiresAt: now + REGIONAL_HUBS_TTL_MS };
      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.json({ success: true, hubs: data });
    }
  } catch (err: any) {
    console.warn('Supabase regional_hubs fetch error, falling back:', err.message);
  }
  return res.json({ success: true, hubs: DEFAULT_REGIONAL_HUBS });
});

hubsRouter.post('/api/regional-hubs', authenticateAdmin, async (req: Request, res: Response) => {
  const { name, city, state, region } = req.body;
  if (!name?.trim() || !city?.trim() || !state?.trim()) {
    return res.status(400).json({
      error: 'VALIDATION_ERROR',
      message: 'Name, City, and State are mandatory fields for creating a regional hub.',
    });
  }

  const cleanName = name.trim();
  const cleanCity = city.trim();
  const cleanState = state.trim();
  const cleanRegion = region?.trim() || 'National';

  const existingDefault = DEFAULT_REGIONAL_HUBS.find(
    (h) =>
      h.city?.trim().toLowerCase() === cleanCity.toLowerCase() &&
      (h.name?.trim().toLowerCase().includes(cleanName.toLowerCase()) ||
        cleanName.toLowerCase().includes(h.name?.trim().toLowerCase()))
  );
  if (existingDefault) {
    return res.status(200).json({ success: true, hub: existingDefault, duplicate: true });
  }

  try {
    const { data: existingDbHubs } = await supabase
      .from('regional_hubs')
      .select('*')
      .or(`name.ilike.%${cleanName}%,city.ilike.%${cleanCity}%`)
      .limit(10);

    const exactMatch = (existingDbHubs || []).find(
      (h: any) =>
        h.city?.trim().toLowerCase() === cleanCity.toLowerCase() &&
        (h.name?.trim().toLowerCase().includes(cleanName.toLowerCase()) ||
          cleanName.toLowerCase().includes(h.name?.trim().toLowerCase()))
    );

    if (exactMatch) {
      return res.status(200).json({ success: true, hub: exactMatch, duplicate: true });
    }

    const hubId = `hub_custom_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const newHub = {
      id: hubId,
      name: `${cleanName} (${cleanCity})`,
      city: cleanCity,
      state: cleanState,
      region: cleanRegion,
      status: 'ACTIVE',
      is_custom: true,
    };

    const { data, error } = await supabase
      .from('regional_hubs')
      .insert([newHub])
      .select()
      .single();

    if (!error && data) {
      cachedRegionalHubs = null;
      return res.status(201).json({ success: true, hub: data });
    }
    return res.status(500).json({ error: 'DB_ERROR', message: error?.message || 'Failed to create regional hub.' });
  } catch (err: any) {
    console.error('Supabase regional_hubs duplicate check/insert error:', err.message);
    return res.status(500).json({ error: 'DB_ERROR', message: err.message || 'Failed to create regional hub.' });
  }
});

hubsRouter.put('/api/regional-hubs/:id', authenticateAdmin, async (req: Request, res: Response) => {
  const { id } = req.params;
  const { name, city, state, region, status } = req.body;
  if (!id) {
    return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Hub ID is required.' });
  }

  const updates: any = { updated_at: new Date().toISOString() };
  if (name?.trim()) updates.name = name.trim();
  if (city?.trim()) updates.city = city.trim();
  if (state?.trim()) updates.state = state.trim();
  if (region?.trim()) updates.region = region.trim();
  if (status) updates.status = status;

  try {
    const { data, error } = await supabase
      .from('regional_hubs')
      .update(updates)
      .eq('id', id)
      .select()
      .maybeSingle();

    cachedRegionalHubs = null;

    if (!error && data) {
      return res.json({ success: true, hub: data });
    }
    return res.status(error ? 500 : 404).json({
      error: error ? 'DB_ERROR' : 'NOT_FOUND',
      message: error?.message || 'Regional hub not found.',
    });
  } catch (err: any) {
    console.error('Supabase regional_hubs update error:', err.message);
    return res.status(500).json({ error: 'DB_ERROR', message: err.message || 'Failed to update regional hub.' });
  }
});

hubsRouter.delete('/api/regional-hubs/:id', authenticateAdmin, async (req: Request, res: Response) => {
  const { id } = req.params;
  if (!id) {
    return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Hub ID is required.' });
  }

  try {
    const { error } = await supabase
      .from('regional_hubs')
      .update({ status: 'INACTIVE', updated_at: new Date().toISOString() })
      .eq('id', id);

    cachedRegionalHubs = null;

    if (!error) {
      return res.json({ success: true, message: `Hub ${id} deactivated successfully.` });
    }
    return res.status(500).json({ error: 'DB_ERROR', message: error.message || 'Failed to deactivate hub.' });
  } catch (err: any) {
    console.error('Supabase regional_hubs deactivate error:', err.message);
    return res.status(500).json({ error: 'DB_ERROR', message: err.message || 'Failed to deactivate hub.' });
  }
});
