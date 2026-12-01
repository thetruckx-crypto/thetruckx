-- Migration: Add vehicle-wise quotation breakdown support for Vendor Quotations
-- Stores individual offered vehicles, requirement matching, availability, and 11-item cost breakdowns.

CREATE TABLE IF NOT EXISTS public.vendor_quotation_vehicles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_quotation_id UUID NOT NULL REFERENCES public.vendor_quotations(id) ON DELETE CASCADE,
    vehicle_id UUID REFERENCES public.vehicles(id) ON DELETE SET NULL,
    registration_number TEXT,
    vehicle_type TEXT NOT NULL,
    body_type TEXT,
    capacity_mt NUMERIC(10, 2) NOT NULL DEFAULT 0,
    quantity_offered INTEGER NOT NULL DEFAULT 1,
    availability_status TEXT NOT NULL DEFAULT 'IMMEDIATE',
    requirement_match_status TEXT NOT NULL DEFAULT 'MATCH',
    match_notes TEXT,
    cost_entry_mode TEXT NOT NULL DEFAULT 'COMPLETE_COST',
    selected_cost_categories JSONB NOT NULL DEFAULT '[]'::jsonb,
    base_freight NUMERIC(14, 2) NOT NULL DEFAULT 0,
    fuel_cost NUMERIC(14, 2) NOT NULL DEFAULT 0,
    driver_charges NUMERIC(14, 2) NOT NULL DEFAULT 0,
    toll_charges NUMERIC(14, 2) NOT NULL DEFAULT 0,
    loading_charges NUMERIC(14, 2) NOT NULL DEFAULT 0,
    unloading_charges NUMERIC(14, 2) NOT NULL DEFAULT 0,
    permit_charges NUMERIC(14, 2) NOT NULL DEFAULT 0,
    gst_tax NUMERIC(14, 2) NOT NULL DEFAULT 0,
    other_charges NUMERIC(14, 2) NOT NULL DEFAULT 0,
    misc_charges NUMERIC(14, 2) NOT NULL DEFAULT 0,
    additional_expenses NUMERIC(14, 2) NOT NULL DEFAULT 0,
    vehicle_total NUMERIC(14, 2) NOT NULL DEFAULT 0,
    remarks TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vendor_quotation_vehicles_quote_id
    ON public.vendor_quotation_vehicles(vendor_quotation_id);

ALTER TABLE public.vendor_quotations
    ADD COLUMN IF NOT EXISTS vehicle_breakdowns JSONB DEFAULT '[]'::jsonb;
