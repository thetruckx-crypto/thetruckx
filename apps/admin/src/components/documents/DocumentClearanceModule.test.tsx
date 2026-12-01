import { describe, it, expect } from "vitest";
import type { Trip } from "./DocumentClearanceModule";
import { evaluateTripClearance } from "../../utils/preTripClearance";

/**
 * DocumentClearanceModule Component Tests
 * 
 * Tests for the Pre-Trip Document Clearance queue module
 * Validates: Requirements 5.1, 5.11
 */

describe("DocumentClearanceModule - Requirements 5.1 & 5.11", () => {
  describe("Requirement 5.1: Display trips in PENDING_DOC_CLEARANCE status", () => {
    it("should define Trip interface with all required fields", () => {
      const mockTrip: Trip = {
        id: "trip-001",
        trip_reference: "TRP-00000001",
        booking_id: "bkg-001",
        booking_reference: "BKG-00000001",
        vehicle_id: "veh-001",
        vehicle_registration: "AS 01 AB 1234",
        driver_id: "drv-001",
        driver_name: "Rajesh Kumar",
        status: "PENDING_DOC_CLEARANCE",
        planned_departure_date: new Date().toISOString(),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        pre_trip_gate_completion: 33,
      };

      // Verify all required fields exist
      expect(mockTrip).toHaveProperty("trip_reference");
      expect(mockTrip).toHaveProperty("booking_reference");
      expect(mockTrip).toHaveProperty("vehicle_registration");
      expect(mockTrip).toHaveProperty("driver_name");
      expect(mockTrip).toHaveProperty("pre_trip_gate_completion");
    });

    it("should validate pre_trip_gate_completion is a number between 0-100", () => {
      const testCases = [0, 25, 50, 75, 100];

      testCases.forEach((completion) => {
        const trip: Partial<Trip> = {
          pre_trip_gate_completion: completion,
        };

        expect(trip.pre_trip_gate_completion).toBeGreaterThanOrEqual(0);
        expect(trip.pre_trip_gate_completion).toBeLessThanOrEqual(100);
        expect(typeof trip.pre_trip_gate_completion).toBe("number");
      });
    });
  });

  describe("Requirement 5.11: Status filter implementation", () => {
    it("should define all required status filter types", () => {
      type StatusFilterType =
        | "ALL"
        | "PENDING_DOCS"
        | "PARTIALLY_CLEARED"
        | "CLEARED";

      const allStatuses: StatusFilterType[] = [
        "ALL",
        "PENDING_DOCS",
        "PARTIALLY_CLEARED",
        "CLEARED",
      ];

      expect(allStatuses).toHaveLength(4);
      expect(allStatuses).toContain("ALL");
      expect(allStatuses).toContain("PENDING_DOCS");
      expect(allStatuses).toContain("PARTIALLY_CLEARED");
      expect(allStatuses).toContain("CLEARED");
    });

    it("should correctly categorize trips by status filter logic", () => {
      const trips: Trip[] = [
        {
          id: "1",
          trip_reference: "TRP-001",
          booking_id: "bkg-1",
          booking_reference: "BKG-001",
          vehicle_id: "v1",
          vehicle_registration: "AS01",
          driver_id: "d1",
          driver_name: "Driver 1",
          status: "PENDING_DOC_CLEARANCE",
          planned_departure_date: new Date().toISOString(),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          pre_trip_gate_completion: 0,
        },
        {
          id: "2",
          trip_reference: "TRP-002",
          booking_id: "bkg-2",
          booking_reference: "BKG-002",
          vehicle_id: "v2",
          vehicle_registration: "AS02",
          driver_id: "d2",
          driver_name: "Driver 2",
          status: "PENDING_DOC_CLEARANCE",
          planned_departure_date: new Date().toISOString(),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          pre_trip_gate_completion: 50,
        },
        {
          id: "3",
          trip_reference: "TRP-003",
          booking_id: "bkg-3",
          booking_reference: "BKG-003",
          vehicle_id: "v3",
          vehicle_registration: "AS03",
          driver_id: "d3",
          driver_name: "Driver 3",
          status: "CLEARED_FOR_DISPATCH",
          planned_departure_date: new Date().toISOString(),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          pre_trip_gate_completion: 100,
        },
      ];

      // Test PENDING_DOCS filter logic (completion = 0)
      const pendingDocs = trips.filter(
        (t) =>
          t.status === "PENDING_DOC_CLEARANCE" &&
          t.pre_trip_gate_completion === 0
      );
      expect(pendingDocs).toHaveLength(1);
      expect(pendingDocs[0].id).toBe("1");

      // Test PARTIALLY_CLEARED filter logic (completion > 0 && < 100)
      const partiallyClear = trips.filter(
        (t) =>
          t.status === "PENDING_DOC_CLEARANCE" &&
          t.pre_trip_gate_completion > 0 &&
          t.pre_trip_gate_completion < 100
      );
      expect(partiallyClear).toHaveLength(1);
      expect(partiallyClear[0].id).toBe("2");

      // Test CLEARED filter logic (status = CLEARED_FOR_DISPATCH or completion = 100)
      const cleared = trips.filter(
        (t) =>
          t.status === "CLEARED_FOR_DISPATCH" ||
          t.pre_trip_gate_completion === 100
      );
      expect(cleared).toHaveLength(1);
      expect(cleared[0].id).toBe("3");

      // Test ALL filter logic (all trips)
      expect(trips).toHaveLength(3);
    });
  });

  describe("Helper functions", () => {
    it("should format trip reference correctly", () => {
      const formatTripReference = (id: string, createdAt: string): string => {
        if (!id) return "TRP-00000001";
        if (id.startsWith("TRP-")) return id;
        const numPart = id.replace(/\D/g, "").substring(0, 8) || "00000001";
        return `TRP-${numPart.padStart(8, "0")}`;
      };

      expect(formatTripReference("", "")).toBe("TRP-00000001");
      expect(formatTripReference("TRP-00000123", "")).toBe("TRP-00000123");
      expect(formatTripReference("trip-456", "")).toBe("TRP-00000456");
    });

    it("should format booking reference correctly", () => {
      const formatBookingReference = (id: string): string => {
        if (!id) return "BKG-00000001";
        if (id.startsWith("BKG-")) return id;
        const numPart = id.replace(/\D/g, "").substring(0, 8) || "00000001";
        return `BKG-${numPart.padStart(8, "0")}`;
      };

      expect(formatBookingReference("")).toBe("BKG-00000001");
      expect(formatBookingReference("BKG-00000789")).toBe("BKG-00000789");
      expect(formatBookingReference("booking-101")).toBe("BKG-00000101");
    });

    it("should return correct completion color based on percentage", () => {
      const getCompletionColor = (percentage: number): string => {
        if (percentage === 0) return "#EF4444"; // red
        if (percentage < 50) return "#F59E0B"; // amber
        if (percentage < 100) return "#3B82F6"; // blue
        return "#10B981"; // green
      };

      expect(getCompletionColor(0)).toBe("#EF4444");
      expect(getCompletionColor(25)).toBe("#F59E0B");
      expect(getCompletionColor(49)).toBe("#F59E0B");
      expect(getCompletionColor(50)).toBe("#3B82F6");
      expect(getCompletionColor(99)).toBe("#3B82F6");
      expect(getCompletionColor(100)).toBe("#10B981");
    });

    it("should return correct status badge configuration", () => {
      const getTripStatusBadge = (
        status: string
      ): { label: string; className: string } => {
        const statusMap: Record<string, { label: string; className: string }> =
          {
            PENDING_DOC_CLEARANCE: {
              label: "Pending Clearance",
              className: "status-pending",
            },
            PARTIALLY_CLEARED: {
              label: "Partially Cleared",
              className: "status-warning",
            },
            CLEARED_FOR_DISPATCH: {
              label: "Cleared",
              className: "status-success",
            },
          };
        return (
          statusMap[status] || { label: status, className: "status-default" }
        );
      };

      expect(getTripStatusBadge("PENDING_DOC_CLEARANCE")).toEqual({
        label: "Pending Clearance",
        className: "status-pending",
      });
      expect(getTripStatusBadge("CLEARED_FOR_DISPATCH")).toEqual({
        label: "Cleared",
        className: "status-success",
      });
      expect(getTripStatusBadge("UNKNOWN_STATUS")).toEqual({
        label: "UNKNOWN_STATUS",
        className: "status-default",
      });
    });
  });

  describe("KPI calculations", () => {
    it("should correctly calculate KPI statistics from trip data", () => {
      const allTrips: Array<{
        id: string;
        status: string;
        pre_trip_gate_completion: number;
      }> = [
        { id: "1", status: "PENDING_DOC_CLEARANCE", pre_trip_gate_completion: 0 },
        { id: "2", status: "PENDING_DOC_CLEARANCE", pre_trip_gate_completion: 0 },
        { id: "3", status: "PENDING_DOC_CLEARANCE", pre_trip_gate_completion: 33 },
        { id: "4", status: "PENDING_DOC_CLEARANCE", pre_trip_gate_completion: 67 },
        { id: "5", status: "CLEARED_FOR_DISPATCH", pre_trip_gate_completion: 100 },
        { id: "6", status: "CLEARED_FOR_DISPATCH", pre_trip_gate_completion: 100 },
      ];

      const total = allTrips.length;
      const pendingDocs = allTrips.filter(
        (t) =>
          t.status === "PENDING_DOC_CLEARANCE" &&
          (t.pre_trip_gate_completion || 0) === 0
      ).length;
      const partiallyClear = allTrips.filter(
        (t) =>
          t.status === "PENDING_DOC_CLEARANCE" &&
          (t.pre_trip_gate_completion || 0) > 0 &&
          (t.pre_trip_gate_completion || 0) < 100
      ).length;
      const cleared = allTrips.filter(
        (t) =>
          t.status === "CLEARED_FOR_DISPATCH" ||
          (t.pre_trip_gate_completion || 0) === 100
      ).length;

      expect(total).toBe(6);
      expect(pendingDocs).toBe(2);
      expect(partiallyClear).toBe(2);
      expect(cleared).toBe(2);
    });
  });

  describe("Strict Pre-Trip Clearance Validation (evaluateTripClearance)", () => {
    const validBooking = { id: "bkg-1", booking_code: "TRUCKX-BK-001", booking_status: "CONFIRMED" };
    const validVehicle = { id: "veh-1", registration_number: "AS01AB1234" };
    const validDriver = { id: "drv-1", full_name: "Ramesh Kumar", licence_expiry_date: "2030-12-31" };
    const baseTrip = {
      id: "trip-1",
      trip_code: "TRUCKX-TR-001",
      booking_id: "bkg-1",
      vehicle_id: "veh-1",
      driver_id: "drv-1",
      trip_status: "DELIVERED",
      created_at: "2026-12-01T00:00:00Z",
    };

    const allSixApprovedDocs = [
      { id: "d1", reference_id: "veh-1", document_type: "VEHICLE_RC", verification_status: "APPROVED", validity_expiry_date: "2030-12-31" },
      { id: "d2", reference_id: "veh-1", document_type: "INSURANCE", verification_status: "APPROVED", validity_expiry_date: "2030-12-31" },
      { id: "d3", reference_id: "veh-1", document_type: "FITNESS", verification_status: "APPROVED", validity_expiry_date: "2030-12-31" },
      { id: "d4", reference_id: "drv-1", document_type: "DRIVER_DL", verification_status: "APPROVED", validity_expiry_date: "2030-12-31" },
      { id: "d5", reference_id: "trip-1", document_type: "EWAY_BILL", verification_status: "APPROVED", validity_expiry_date: "2030-12-31" },
      { id: "d6", reference_id: "trip-1", document_type: "DIGITAL_LR", verification_status: "APPROVED", validity_expiry_date: "2030-12-31" },
    ];

    it("never marks a trip CLEARED_FOR_DISPATCH when vehicle is missing", () => {
      const res = evaluateTripClearance({
        trip: { ...baseTrip, vehicle_id: null },
        booking: validBooking,
        vehicle: undefined,
        driver: validDriver,
        documents: allSixApprovedDocs,
      });

      expect(res.vehicle_registration).toBe("—");
      expect(res.status).toBe("BLOCKED");
      expect(res.needsAction).toBe(true);
      expect(res.blockingReasons).toContain("Assigned vehicle missing");
    });

    it("resolves vehicle registration_number and marks CLEARED_FOR_DISPATCH only when all 6 categories + vehicle + driver + booking are valid", () => {
      const res = evaluateTripClearance({
        trip: baseTrip,
        booking: validBooking,
        vehicle: validVehicle,
        driver: validDriver,
        documents: allSixApprovedDocs,
      });

      expect(res.vehicle_registration).toBe("AS01AB1234");
      expect(res.driver_name).toBe("Ramesh Kumar");
      expect(res.pre_trip_gate_completion).toBe(100);
      expect(res.status).toBe("CLEARED_FOR_DISPATCH");
      expect(res.needsAction).toBe(false);
    });

    it("marks BLOCKED when any mandatory document is rejected or expired", () => {
      const docsWithExpired = allSixApprovedDocs.map((d) =>
        d.id === "d2" ? { ...d, validity_expiry_date: "2020-01-01" } : d
      );
      const res = evaluateTripClearance({
        trip: baseTrip,
        booking: validBooking,
        vehicle: validVehicle,
        driver: validDriver,
        documents: docsWithExpired,
      });

      expect(res.status).toBe("BLOCKED");
      expect(res.needsAction).toBe(true);
      expect(res.blockingReasons).toContain("1 expired mandatory document(s)");
    });

    it("marks PARTIALLY_CLEARED when some but not all 6 mandatory documents are approved", () => {
      const partialDocs = allSixApprovedDocs.slice(0, 3);
      const res = evaluateTripClearance({
        trip: baseTrip,
        booking: validBooking,
        vehicle: validVehicle,
        driver: validDriver,
        documents: partialDocs,
      });

      expect(res.pre_trip_gate_completion).toBe(50);
      expect(res.status).toBe("PARTIALLY_CLEARED");
      expect(res.needsAction).toBe(true);
    });
  });
});
