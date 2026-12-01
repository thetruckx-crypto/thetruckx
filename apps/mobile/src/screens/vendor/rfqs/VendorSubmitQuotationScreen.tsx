import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  SafeAreaView,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
  Alert,
  Modal,
  Dimensions,
} from 'react-native';
import {
  ChevronLeft,
  DollarSign,
  Clock,
  Truck,
  Users,
  FileText,
  ArrowRight,
  ShieldCheck,
  Check,
  MapPin,
  Package,
  AlertTriangle,
  Plus,
  Trash2,
  CheckCircle2,
  XCircle,
} from 'lucide-react-native';
import { vendorService } from '../../../services/vendorService';
import { formatINR, numberToIndianWords } from '../../../utils/formatters';

interface VendorSubmitQuotationScreenProps {
  vendorId: string;
  requirement: any;
  onBack: () => void;
  onSubmitSuccess: (data: { quotationId: string; quotedRate: number; transitDays: number }) => void;
}

type AvailabilityStatus = 'IMMEDIATE' | 'AVAILABLE_ON_DATE' | 'STANDBY';
type MatchStatus = 'MATCH' | 'PARTIAL_MATCH' | 'DOES_NOT_MATCH';
type CostEntryMode = 'COMPLETE_COST' | 'COST_BREAKDOWN';

interface OfferedVehicleDraft {
  key: string;
  vehicleId?: string;
  registrationNumber: string;
  vehicleType: string;
  bodyType: string;
  capacityMt: string;
  availabilityStatus: AvailabilityStatus;
  costEntryMode: CostEntryMode;
  completeCost: string;
  selectedCategories: string[];
  remarks: string;
  baseFreight: string;
  fuelCost: string;
  driverCharges: string;
  tollCharges: string;
  loadingCharges: string;
  unloadingCharges: string;
  permitCharges: string;
  gstTax: string;
  otherCharges: string;
}

const COST_FIELDS: Array<{ key: keyof OfferedVehicleDraft; label: string }> = [
  { key: 'baseFreight', label: 'Base Freight' },
  { key: 'fuelCost', label: 'Fuel / Diesel' },
  { key: 'driverCharges', label: 'Driver Charges' },
  { key: 'tollCharges', label: 'Toll Charges' },
  { key: 'loadingCharges', label: 'Loading Charges' },
  { key: 'unloadingCharges', label: 'Unloading Charges' },
  { key: 'permitCharges', label: 'Permit Charges' },
  { key: 'gstTax', label: 'Taxes / GST' },
  { key: 'otherCharges', label: 'Other Charges' },
];

const createEmptyVehicleDraft = (seed?: any): OfferedVehicleDraft => ({
  key: `veh_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
  vehicleId: seed?.id || undefined,
  registrationNumber: seed?.registrationNumber || '',
  vehicleType: seed?.vehicleType || '',
  bodyType: seed?.bodyType || '',
  capacityMt: seed?.capacityMt ? String(seed.capacityMt) : '',
  availabilityStatus: 'IMMEDIATE',
  costEntryMode: 'COMPLETE_COST',
  completeCost: '',
  selectedCategories: ['baseFreight'],
  remarks: '',
  baseFreight: '',
  fuelCost: '',
  driverCharges: '',
  tollCharges: '',
  loadingCharges: '',
  unloadingCharges: '',
  permitCharges: '',
  gstTax: '',
  otherCharges: '',
});

const parseCost = (val: string) => {
  const n = parseFloat(String(val || '0').replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) && n >= 0 ? n : 0;
};

const calcVehicleTotal = (v: OfferedVehicleDraft) => {
  if (v.costEntryMode === 'COMPLETE_COST') {
    return parseCost(v.completeCost);
  }
  return COST_FIELDS.reduce((sum, f) => {
    if (!v.selectedCategories.includes(String(f.key))) return sum;
    return sum + parseCost(String(v[f.key] || '0'));
  }, 0);
};

const computeRequirementMatch = (
  draft: OfferedVehicleDraft,
  requiredType: string,
  requiredPerVehMt: number,
  requiredBodyType?: string
): { status: MatchStatus; note: string } => {
  const offeredType = draft.vehicleType.trim().toLowerCase();
  const reqType = (requiredType || '').trim().toLowerCase();
  const offeredBody = draft.bodyType.trim().toLowerCase();
  const reqBody = (requiredBodyType || '').trim().toLowerCase();
  const offeredCap = parseFloat(draft.capacityMt) || 0;

  if (!offeredType || offeredCap <= 0) {
    return {
      status: 'DOES_NOT_MATCH',
      note: 'Enter vehicle type and capacity (MT) to validate requirement match.',
    };
  }

  let typeExact = true;
  let typeMismatch = false;
  if (reqType && reqType !== 'commercial carrier' && reqType !== 'any') {
    const reqTokens = reqType.split(/[^a-z0-9]+/).filter((t) => t.length > 2);
    const offTokens = offeredType.split(/[^a-z0-9]+/).filter((t) => t.length > 2);
    const overlap = reqTokens.filter((t) => offeredType.includes(t) || offTokens.includes(t));
    if (offeredType === reqType || offeredType.includes(reqType) || reqType.includes(offeredType)) {
      typeExact = true;
    } else if (overlap.length > 0) {
      typeExact = false;
    } else {
      const incompatiblePairs: Array<[string, string]> = [
        ['tanker', 'container'],
        ['tanker', 'flatbed'],
        ['tipper', 'container'],
        ['refrigerated', 'open'],
        ['reefer', 'open'],
      ];
      const hasHardConflict = incompatiblePairs.some(
        ([a, b]) => (reqType.includes(a) && offeredType.includes(b)) || (reqType.includes(b) && offeredType.includes(a))
      );
      if (hasHardConflict) {
        typeMismatch = true;
      } else {
        typeExact = false;
      }
    }
  }

  let bodyMismatch = false;
  let bodyPartial = false;
  if (reqBody && reqBody !== 'any') {
    if (!offeredBody) {
      bodyPartial = true;
    } else if (!offeredBody.includes(reqBody) && !reqBody.includes(offeredBody)) {
      bodyMismatch = true;
    }
  }

  let capStatus: 'OK' | 'PARTIAL' | 'FAIL' = 'OK';
  if (requiredPerVehMt > 0) {
    if (offeredCap >= requiredPerVehMt) {
      capStatus = 'OK';
    } else if (offeredCap >= requiredPerVehMt * 0.75) {
      capStatus = 'PARTIAL';
    } else {
      capStatus = 'FAIL';
    }
  }

  if (typeMismatch || bodyMismatch || capStatus === 'FAIL') {
    const reasons = [];
    if (typeMismatch) reasons.push(`Vehicle type "${draft.vehicleType}" does not match "${requiredType}"`);
    if (bodyMismatch) reasons.push(`Body type "${draft.bodyType}" does not match "${requiredBodyType}"`);
    if (capStatus === 'FAIL') reasons.push(`Capacity ${offeredCap} MT is below required ${requiredPerVehMt} MT`);
    return { status: 'DOES_NOT_MATCH', note: reasons.join(' • ') };
  }

  if (!typeExact || bodyPartial || capStatus === 'PARTIAL') {
    const notes = [];
    if (!typeExact) notes.push(`Alternative vehicle type (${draft.vehicleType} vs ${requiredType})`);
    if (bodyPartial) notes.push(`Body type not specified (Required: ${requiredBodyType})`);
    if (capStatus === 'PARTIAL') notes.push(`Capacity ${offeredCap} MT slightly under ${requiredPerVehMt} MT`);
    return { status: 'PARTIAL_MATCH', note: notes.join(' • ') };
  }

  return { status: 'MATCH', note: 'Matches required vehicle type, capacity & specifications' };
};

export const VendorSubmitQuotationScreen: React.FC<VendorSubmitQuotationScreenProps> = ({
  vendorId,
  requirement,
  onBack,
  onSubmitSuccess,
}) => {
  const [transitDays, setTransitDays] = useState('3');
  const [validUntilDays, setValidUntilDays] = useState('3');
  const [estimatedPickupDate, setEstimatedPickupDate] = useState('');
  const [estimatedDeliveryDate, setEstimatedDeliveryDate] = useState('');
  const [remarks, setRemarks] = useState('');

  const [vehicles, setVehicles] = useState<any[]>([]);
  const [offeredVehicles, setOfferedVehicles] = useState<OfferedVehicleDraft[]>([
    createEmptyVehicleDraft(),
  ]);

  const [drivers, setDrivers] = useState<any[]>([]);
  const [selectedDriverId, setSelectedDriverId] = useState<string | undefined>(undefined);

  const [loading, setLoading] = useState(false);
  const [showMoreQuoteOptions, setShowMoreQuoteOptions] = useState(false);
  const [expandedVehicleMore, setExpandedVehicleMore] = useState<Record<string, boolean>>({});
  const [loadingFleet, setLoadingFleet] = useState(true);
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [activeReq, setActiveReq] = useState<any>(() => requirement?.rawRequirement || requirement || {});

  useEffect(() => {
    const base = requirement?.rawRequirement || requirement || {};
    setActiveReq(base);

    const targetId = base?.id || requirement?.id;
    if (!targetId) return;

    (async () => {
      try {
        const fullDetails = await vendorService.getRequirementDetails(targetId, vendorId);
        if (fullDetails) {
          setActiveReq((prev: any) => ({ ...prev, ...fullDetails }));
        }
      } catch {
        // Retain initial requirement payload
      }
    })();
  }, [requirement, vendorId]);

  useEffect(() => {
    (async () => {
      try {
        const [vList, dList] = await Promise.all([
          vendorService.getVendorVehicles(vendorId),
          vendorService.getVendorDrivers(vendorId),
        ]);
        setVehicles(vList);
        setDrivers(dList);

        if (vList.length > 0) {
          const verified = vList.find((v: any) => v.verificationStatus === 'APPROVED' || v.status === 'ACTIVE') || vList[0];
          if (verified) {
            setOfferedVehicles((prev) => {
              if (prev.length === 1 && !prev[0].vehicleType && !prev[0].registrationNumber) {
                return [createEmptyVehicleDraft(verified)];
              }
              return prev;
            });
          }
        }
        if (dList.length > 0) {
          const verified = dList.find((d: any) => d.status === 'APPROVED' || d.verificationStatus === 'APPROVED');
          if (verified?.id) setSelectedDriverId(verified.id);
        }
      } catch {
        // Keep empty
      } finally {
        setLoadingFleet(false);
      }
    })();
  }, [vendorId]);

  const buildFullAddress = (addr?: string, city?: string, state?: string, pin?: string) => {
    const base = (addr || '').trim();
    const lower = base.toLowerCase();
    const extras = [city, state, pin]
      .map((p) => (p ? String(p).trim() : ''))
      .filter((p) => p && !lower.includes(p.toLowerCase()));
    return [base, ...extras].filter(Boolean).join(', ');
  };

  const displayReqCode =
    activeReq.requirementCode ||
    activeReq.requirement_code ||
    activeReq.requirementNumber ||
    activeReq.id ||
    'TRUCKX-REQ';
  const fullPickupAddress =
    buildFullAddress(
      activeReq.pickupAddress || activeReq.pickup_address,
      activeReq.pickupCity || activeReq.pickup_city,
      activeReq.pickupState || activeReq.pickup_state,
      activeReq.pickupPincode || activeReq.pickup_pincode
    ) || 'Pickup Address Not Specified';
  const fullDestinationAddress =
    buildFullAddress(
      activeReq.destinationAddress || activeReq.deliveryAddress || activeReq.destination_address || activeReq.delivery_address,
      activeReq.destinationCity || activeReq.deliveryCity || activeReq.destination_city || activeReq.delivery_city,
      activeReq.destinationState || activeReq.deliveryState || activeReq.destination_state,
      activeReq.destinationPincode || activeReq.deliveryPincode || activeReq.destination_pincode
    ) || 'Destination Address Not Specified';
  const reqVehiclesCount = Number(activeReq.vehiclesCount || activeReq.vehicleCount || activeReq.vehicles_count) || 1;
  const reqVehicleType = activeReq.vehicleType || activeReq.vehicle_type || 'Commercial Carrier';
  const rawWeight =
    activeReq.requiredCapacityMt ??
    activeReq.required_capacity_mt ??
    activeReq.weight ??
    activeReq.cargo_weight;
  const capacityMt = rawWeight ? parseFloat(String(rawWeight).replace(/[^0-9.]/g, '')) || 0 : 0;
  const loadPerVehicleMt =
    capacityMt > 0 && reqVehiclesCount > 0 ? +(capacityMt / reqVehiclesCount).toFixed(2) : 0;
  const targetPerVehMt = loadPerVehicleMt > 0 ? loadPerVehicleMt : capacityMt;
  const specialReqsText = [
    Array.isArray(activeReq.handlingRequirements) && activeReq.handlingRequirements.length > 0
      ? `Handling: ${activeReq.handlingRequirements.join(', ')}`
      : null,
    activeReq.isHazardous ? 'Hazardous Cargo' : null,
    activeReq.transitInsuranceNeeded ? 'Transit Insurance Required' : null,
    activeReq.specialInstructions ? String(activeReq.specialInstructions).trim() : null,
  ]
    .filter(Boolean)
    .join(' • ');

  const reqBodyType = activeReq.bodyType || activeReq.body_type || '';
  const maxPermittedVehicles = Math.max(1, reqVehiclesCount);
  const maxVehiclesReached = offeredVehicles.length >= maxPermittedVehicles;

  const updateOfferedVehicle = (key: string, patch: Partial<OfferedVehicleDraft>) => {
    setOfferedVehicles((prev) => prev.map((v) => (v.key === key ? { ...v, ...patch } : v)));
  };

  const toggleCostCategory = (draftKey: string, catKey: string) => {
    setOfferedVehicles((prev) =>
      prev.map((v) => {
        if (v.key !== draftKey) return v;
        const exists = v.selectedCategories.includes(catKey);
        const nextCats = exists
          ? v.selectedCategories.filter((c) => c !== catKey)
          : [...v.selectedCategories, catKey];
        return { ...v, selectedCategories: nextCats };
      })
    );
  };

  const assignRegisteredVehicle = (draftKey: string, regVeh: any) => {
    const normalizedReg = String(regVeh.registrationNumber || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    const isDuplicate = offeredVehicles.some(
      (v) =>
        v.key !== draftKey &&
        ((v.vehicleId && regVeh.id && v.vehicleId === regVeh.id) ||
          (normalizedReg && v.registrationNumber.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') === normalizedReg))
    );
    if (isDuplicate) {
      Alert.alert(
        'Duplicate Vehicle',
        `${regVeh.registrationNumber || 'This vehicle'} is already added to this quotation.`
      );
      return;
    }

    updateOfferedVehicle(draftKey, {
      vehicleId: regVeh.id,
      registrationNumber: regVeh.registrationNumber || '',
      vehicleType: regVeh.vehicleType || '',
      bodyType: regVeh.bodyType || '',
      capacityMt: regVeh.capacityMt ? String(regVeh.capacityMt) : '',
    });
  };

  const addVehicleSlot = () => {
    if (offeredVehicles.length >= maxPermittedVehicles) {
      Alert.alert(
        'Vehicle Limit Reached',
        'Maximum required vehicle quantity reached. You cannot add additional vehicles.'
      );
      return;
    }
    setOfferedVehicles((prev) => [...prev, createEmptyVehicleDraft()]);
  };

  const removeVehicleSlot = (key: string) => {
    if (offeredVehicles.length <= 1) return;
    setOfferedVehicles((prev) => prev.filter((v) => v.key !== key));
  };

  const vehicleMatches = offeredVehicles.map((v) => ({
    draft: v,
    match: computeRequirementMatch(v, reqVehicleType, targetPerVehMt, reqBodyType),
    total: calcVehicleTotal(v),
  }));

  const currentRateNum = vehicleMatches.reduce((sum, item) => sum + item.total, 0);
  const totalVehiclesOffered = offeredVehicles.length;
  const totalOfferedCapacityMt = offeredVehicles.reduce(
    (sum, v) => sum + (parseFloat(v.capacityMt) || 0),
    0
  );
  const totalGstTax = offeredVehicles.reduce(
    (sum, v) =>
      v.costEntryMode === 'COST_BREAKDOWN' && v.selectedCategories.includes('gstTax')
        ? sum + parseCost(v.gstTax)
        : sum,
    0
  );
  const hasNonMatchingVehicle = vehicleMatches.some((m) => m.match.status === 'DOES_NOT_MATCH');
  const rateInWords = currentRateNum > 0 ? numberToIndianWords(currentRateNum) : '';
  const ratePerMt = capacityMt > 0 && currentRateNum > 0 ? Math.round(currentRateNum / capacityMt) : null;

  const handleInitiateSubmit = () => {
    if (offeredVehicles.length === 0) {
      Alert.alert('Vehicle Required', 'Please add at least one valid vehicle to your quotation.');
      return;
    }

    if (offeredVehicles.length > maxPermittedVehicles) {
      Alert.alert(
        'Quantity Limit Exceeded',
        `Maximum required vehicle quantity (${maxPermittedVehicles}) exceeded.`
      );
      return;
    }

    const seenRegs = new Set<string>();
    const seenVehIds = new Set<string>();

    for (let i = 0; i < vehicleMatches.length; i += 1) {
      const { draft, total } = vehicleMatches[i];
      const label = `Vehicle ${i + 1}`;
      const normReg = draft.registrationNumber.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

      if (!normReg || normReg.length < 4) {
        Alert.alert('Invalid Registration', `${label}: Please enter a valid vehicle registration number.`);
        return;
      }
      if (seenRegs.has(normReg)) {
        Alert.alert('Duplicate Vehicle', `Duplicate registration number (${draft.registrationNumber.trim()}) is not allowed in the same quotation.`);
        return;
      }
      seenRegs.add(normReg);

      if (draft.vehicleId) {
        if (seenVehIds.has(draft.vehicleId)) {
          Alert.alert('Duplicate Vehicle', `${label}: This vehicle is already assigned in this quotation.`);
          return;
        }
        seenVehIds.add(draft.vehicleId);
      }

      if (!draft.vehicleType.trim() || !(parseFloat(draft.capacityMt) > 0)) {
        Alert.alert('Incomplete Vehicle Details', `${label}: Please provide vehicle type and capacity (MT).`);
        return;
      }

      if (draft.costEntryMode === 'COMPLETE_COST') {
        if (parseCost(draft.completeCost) <= 0) {
          Alert.alert('Vehicle Cost Required', `${label}: Please enter a valid complete vehicle cost greater than ₹0.`);
          return;
        }
      } else {
        if (draft.selectedCategories.length === 0) {
          Alert.alert('Cost Breakdown Required', `${label}: Please select at least one cost category or switch to Complete Cost.`);
          return;
        }
        if (total <= 0) {
          Alert.alert('Vehicle Cost Required', `${label}: Selected cost breakdown total must be greater than ₹0.`);
          return;
        }
      }
    }

    if (hasNonMatchingVehicle) {
      Alert.alert(
        'Requirement Not Matched',
        'One or more offered vehicles are marked Not Matched with client requirements. Please edit the vehicle details before submitting.'
      );
      return;
    }

    if (currentRateNum <= 0) {
      Alert.alert('Required Rate', 'Total quotation amount must be greater than ₹0.');
      return;
    }

    const daysNum = parseInt(transitDays, 10);
    if (!daysNum || daysNum < 1) {
      Alert.alert('Required Field', 'Please enter estimated transit days.');
      return;
    }

    setSubmitError(null);
    setConfirmModalOpen(true);
  };

  const handleConfirmedSubmit = async () => {
    if (loading) return;
    const daysNum = parseInt(transitDays, 10) || 3;
    const validDaysNum = parseInt(validUntilDays, 10) || 3;

    const breakdownsPayload = vehicleMatches.map(({ draft, match, total }) => {
      const isBreakdown = draft.costEntryMode === 'COST_BREAKDOWN';
      const hasCat = (cat: string) => isBreakdown && draft.selectedCategories.includes(cat);
      return {
        vehicleId: draft.vehicleId,
        registrationNumber: draft.registrationNumber.trim().toUpperCase(),
        vehicleType: draft.vehicleType.trim(),
        bodyType: draft.bodyType.trim(),
        capacityMt: parseFloat(draft.capacityMt) || 0,
        quantityOffered: 1,
        availabilityStatus: draft.availabilityStatus,
        requirementMatchStatus: match.status,
        matchNotes: match.note,
        costEntryMode: draft.costEntryMode,
        selectedCostCategories: isBreakdown ? draft.selectedCategories : [],
        completeCost: !isBreakdown ? total : undefined,
        baseFreight: hasCat('baseFreight') ? parseCost(draft.baseFreight) : 0,
        fuelCost: hasCat('fuelCost') ? parseCost(draft.fuelCost) : 0,
        driverCharges: hasCat('driverCharges') ? parseCost(draft.driverCharges) : 0,
        tollCharges: hasCat('tollCharges') ? parseCost(draft.tollCharges) : 0,
        loadingCharges: hasCat('loadingCharges') ? parseCost(draft.loadingCharges) : 0,
        unloadingCharges: hasCat('unloadingCharges') ? parseCost(draft.unloadingCharges) : 0,
        permitCharges: hasCat('permitCharges') ? parseCost(draft.permitCharges) : 0,
        gstTax: hasCat('gstTax') ? parseCost(draft.gstTax) : 0,
        otherCharges: hasCat('otherCharges') ? parseCost(draft.otherCharges) : 0,
        miscCharges: 0,
        additionalExpenses: 0,
        vehicleTotal: total,
        remarks: draft.remarks.trim(),
      };
    });

    setSubmitError(null);
    setLoading(true);
    try {
      const res = await vendorService.submitQuotation({
        vendorId,
        requirementId: activeReq?.id || requirement?.id || requirement?.requirementCode || '',
        vehicleId: offeredVehicles[0]?.vehicleId,
        driverId: selectedDriverId,
        quotedRate: currentRateNum,
        transitDays: daysNum,
        validUntilDays: validDaysNum,
        estimatedPickupDate: estimatedPickupDate.trim() || undefined,
        estimatedDeliveryDate: estimatedDeliveryDate.trim() || undefined,
        remarks: remarks.trim(),
        vehicleBreakdowns: breakdownsPayload,
      });

      if (res.success) {
        setSubmitError(null);
        setConfirmModalOpen(false);
        onSubmitSuccess({
          quotationId: res.quotationId,
          quotedRate: currentRateNum,
          transitDays: daysNum,
        });
      } else {
        const errMsg = res.error || 'Failed to record quotation. Please retry.';
        setSubmitError(errMsg);
      }
    } catch (e: any) {
      setSubmitError(e?.message || 'Error submitting quote. Please retry.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.scrollContainer} bounces={false} keyboardShouldPersistTaps="handled">
          {/* Header Bar */}
          <View style={styles.headerBar}>
            <TouchableOpacity style={styles.backBtn} onPress={onBack} accessibilityLabel="Back">
              <ChevronLeft size={22} color="#0F172A" />
            </TouchableOpacity>
            <View style={styles.headerTextWrap}>
              <Text style={styles.headerTitle}>Submit Freight Quotation</Text>
              <Text style={styles.headerSubtitle} numberOfLines={1}>
                {requirement?.id || 'Commercial Bid Entry'}
              </Text>
            </View>
          </View>

          {/* Content */}
          <View style={styles.contentWrap}>
            <View style={styles.headingWrap}>
              <Text style={styles.titleText}>
                Submit Freight <Text style={styles.goldText}>Quotation</Text>
              </Text>
              <Text style={styles.subText}>
                Enter your competitive carrier rate for this verified transport requirement.
              </Text>
            </View>

            {/* Compact RFQ Summary Card */}
            <View style={[styles.card, { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0', marginBottom: 14, paddingVertical: 12 }]}>
              <View style={[styles.cardHeader, { marginBottom: 6 }]}>
                <FileText size={15} color="#F05A22" />
                <Text style={styles.cardHeaderText}>RFQ • {displayReqCode}</Text>
              </View>
              <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#0F172A', lineHeight: 18 }}>
                {fullPickupAddress} → {fullDestinationAddress}
              </Text>
              <Text style={{ fontSize: 12, color: '#475569', fontWeight: '600', marginTop: 4 }}>
                Required: {reqVehiclesCount} × {reqVehicleType} • {capacityMt} MT{loadPerVehicleMt > 0 ? ` (${loadPerVehicleMt} MT/veh)` : ''} • {activeReq.materialType || 'Cargo'}
              </Text>
              {specialReqsText ? (
                <Text style={{ fontSize: 11, color: '#9A3412', fontWeight: '700', marginTop: 4 }}>
                  Note: {specialReqsText}
                </Text>
              ) : null}
            </View>

            {/* Offered Vehicles & Vehicle-Wise Cost Entry */}
            <View style={{ marginBottom: 14 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Truck size={16} color="#F05A22" />
                  <Text style={styles.cardHeaderText}>
                    OFFERED VEHICLES ({offeredVehicles.length}/{maxPermittedVehicles}) *
                  </Text>
                </View>
                {!maxVehiclesReached && (
                  <TouchableOpacity
                    style={styles.addVehicleBtn}
                    onPress={addVehicleSlot}
                    activeOpacity={0.8}
                  >
                    <Plus size={14} color="#FFFFFF" />
                    <Text style={styles.addVehicleBtnText}>Add Another Vehicle</Text>
                  </TouchableOpacity>
                )}
              </View>

              {maxVehiclesReached && (
                <View style={styles.limitBanner}>
                  <AlertTriangle size={14} color="#B45309" />
                  <Text style={styles.limitBannerText}>
                    Maximum required vehicle quantity reached. You cannot add additional vehicles.
                  </Text>
                </View>
              )}

              {vehicleMatches.map(({ draft, match, total }, idx) => {
                const matchColors =
                  match.status === 'MATCH'
                    ? { bg: '#ECFDF5', border: '#A7F3D0', text: '#047857', label: 'Match' }
                    : match.status === 'PARTIAL_MATCH'
                    ? { bg: '#FFFBEB', border: '#FDE68A', text: '#B45309', label: 'Partial Match' }
                    : { bg: '#FEF2F2', border: '#FECACA', text: '#B91C1C', label: 'Not Matched' };

                return (
                  <View key={draft.key} style={[styles.card, { marginBottom: 14, borderColor: matchColors.border }]}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                      <Text style={{ fontSize: 13, fontWeight: '800', color: '#0F172A' }}>
                        Vehicle {idx + 1} {draft.registrationNumber ? `• ${draft.registrationNumber}` : ''}
                      </Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <View style={[styles.matchBadge, { backgroundColor: matchColors.bg, borderColor: matchColors.border }]}>
                          {match.status === 'MATCH' ? (
                            <CheckCircle2 size={12} color={matchColors.text} />
                          ) : match.status === 'PARTIAL_MATCH' ? (
                            <AlertTriangle size={12} color={matchColors.text} />
                          ) : (
                            <XCircle size={12} color={matchColors.text} />
                          )}
                          <Text style={[styles.matchBadgeText, { color: matchColors.text }]}>{matchColors.label}</Text>
                        </View>
                        {offeredVehicles.length > 1 && (
                          <TouchableOpacity
                            onPress={() => removeVehicleSlot(draft.key)}
                            style={styles.removeVehBtn}
                            accessibilityLabel="Remove vehicle"
                          >
                            <Trash2 size={14} color="#DC2626" />
                          </TouchableOpacity>
                        )}
                      </View>
                    </View>

                    {/* Requirement Matching Comparison Strip */}
                    <View style={[styles.matchCompareBox, { backgroundColor: matchColors.bg, borderColor: matchColors.border }]}>
                      <Text style={{ fontSize: 11, fontWeight: '700', color: '#334155' }}>
                        Required: {reqVehicleType} ({targetPerVehMt > 0 ? `${targetPerVehMt} MT` : 'Any MT'}) • Offered: {draft.vehicleType || '—'} ({draft.capacityMt || '0'} MT)
                      </Text>
                      <Text style={{ fontSize: 11, color: matchColors.text, fontWeight: '600', marginTop: 2 }}>
                        {match.note}
                      </Text>
                    </View>

                    {/* Quick Pick from Vendor's Registered Fleet */}
                    {!loadingFleet && vehicles.length > 0 && (
                      <View style={styles.fieldGroup}>
                        <Text style={styles.fieldLabel}>Select From Registered Fleet (Optional)</Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pillsScroll}>
                          {vehicles.map((v) => {
                            const isSel = draft.vehicleId === v.id;
                            return (
                              <TouchableOpacity
                                key={v.id}
                                style={[styles.fleetPill, isSel && styles.fleetPillActive]}
                                onPress={() => assignRegisteredVehicle(draft.key, v)}
                              >
                                <Truck size={12} color={isSel ? '#FFFFFF' : '#F05A22'} />
                                <Text style={[styles.fleetPillText, isSel && styles.fleetPillTextActive]}>
                                  {v.registrationNumber} • {v.vehicleType} ({v.capacityMt || 0} MT)
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </ScrollView>
                      </View>
                    )}

                    {/* Vehicle Specifications */}
                    <View style={styles.twoColRow}>
                      <View style={styles.halfCol}>
                        <Text style={styles.fieldLabel}>Registration No. *</Text>
                        <TextInput
                          style={styles.compactInput}
                          placeholder="e.g. AP39AB1234"
                          placeholderTextColor="#94A3B8"
                          autoCapitalize="characters"
                          value={draft.registrationNumber}
                          onChangeText={(txt) => updateOfferedVehicle(draft.key, { registrationNumber: txt, vehicleId: undefined })}
                        />
                      </View>
                      <View style={styles.halfCol}>
                        <Text style={styles.fieldLabel}>Vehicle Type *</Text>
                        <TextInput
                          style={styles.compactInput}
                          placeholder="e.g. 40ft Trailer"
                          placeholderTextColor="#94A3B8"
                          value={draft.vehicleType}
                          onChangeText={(txt) => updateOfferedVehicle(draft.key, { vehicleType: txt })}
                        />
                      </View>
                    </View>

                    <View style={styles.twoColRow}>
                      <View style={styles.halfCol}>
                        <Text style={styles.fieldLabel}>Capacity (MT) *</Text>
                        <TextInput
                          style={styles.compactInput}
                          placeholder="e.g. 40"
                          placeholderTextColor="#94A3B8"
                          keyboardType="decimal-pad"
                          value={draft.capacityMt}
                          onChangeText={(txt) => updateOfferedVehicle(draft.key, { capacityMt: txt })}
                        />
                      </View>
                      <View style={[styles.halfCol, { justifyContent: 'flex-end' }]}>
                        <TouchableOpacity
                          style={styles.moreToggleBtn}
                          onPress={() =>
                            setExpandedVehicleMore((prev) => ({ ...prev, [draft.key]: !prev[draft.key] }))
                          }
                        >
                          <Text style={styles.moreToggleText}>
                            {expandedVehicleMore[draft.key] ? 'Hide Options ▲' : 'More Options ▼'}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>

                    {expandedVehicleMore[draft.key] && (
                      <View style={{ backgroundColor: '#F8FAFC', borderRadius: 8, padding: 10, marginBottom: 8, borderWidth: 1, borderColor: '#E2E8F0' }}>
                        <View style={{ marginBottom: 8 }}>
                          <Text style={styles.fieldLabel}>Body Type</Text>
                          <TextInput
                            style={styles.compactInput}
                            placeholder="Open / Closed / Flatbed"
                            placeholderTextColor="#94A3B8"
                            value={draft.bodyType}
                            onChangeText={(txt) => updateOfferedVehicle(draft.key, { bodyType: txt })}
                          />
                        </View>
                        <View style={{ marginBottom: 8 }}>
                          <Text style={styles.fieldLabel}>Vehicle Availability</Text>
                          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
                            {(
                              [
                                { id: 'IMMEDIATE', label: 'Immediate' },
                                { id: 'AVAILABLE_ON_DATE', label: 'Available On Date' },
                                { id: 'STANDBY', label: 'Standby' },
                              ] as Array<{ id: AvailabilityStatus; label: string }>
                            ).map((opt) => {
                              const active = draft.availabilityStatus === opt.id;
                              return (
                                <TouchableOpacity
                                  key={opt.id}
                                  style={[styles.availChip, active && styles.availChipActive]}
                                  onPress={() => updateOfferedVehicle(draft.key, { availabilityStatus: opt.id })}
                                >
                                  <Text style={[styles.availChipText, active && styles.availChipTextActive]}>
                                    {opt.label}
                                  </Text>
                                </TouchableOpacity>
                              );
                            })}
                          </View>
                        </View>
                        <View>
                          <Text style={styles.fieldLabel}>Vehicle Remarks</Text>
                          <TextInput
                            style={styles.compactInput}
                            placeholder="Optional notes for this vehicle..."
                            placeholderTextColor="#94A3B8"
                            value={draft.remarks}
                            onChangeText={(txt) => updateOfferedVehicle(draft.key, { remarks: txt })}
                          />
                        </View>
                      </View>
                    )}

                    {/* Flexible Vehicle Cost Entry: Complete Cost OR Detailed Cost Breakdown */}
                    <View style={{ marginTop: 6, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#E2E8F0' }}>
                      <Text style={{ fontSize: 11, fontWeight: '800', color: '#F05A22', textTransform: 'uppercase', marginBottom: 8 }}>
                        Vehicle {idx + 1} Cost Entry *
                      </Text>

                      <View style={styles.costModeRow}>
                        <TouchableOpacity
                          style={[
                            styles.costModeTab,
                            draft.costEntryMode === 'COMPLETE_COST' && styles.costModeTabActive,
                          ]}
                          onPress={() => updateOfferedVehicle(draft.key, { costEntryMode: 'COMPLETE_COST' })}
                        >
                          <Text
                            style={[
                              styles.costModeTabText,
                              draft.costEntryMode === 'COMPLETE_COST' && styles.costModeTabTextActive,
                            ]}
                          >
                            Enter Complete Cost
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[
                            styles.costModeTab,
                            draft.costEntryMode === 'COST_BREAKDOWN' && styles.costModeTabActive,
                          ]}
                          onPress={() => updateOfferedVehicle(draft.key, { costEntryMode: 'COST_BREAKDOWN' })}
                        >
                          <Text
                            style={[
                              styles.costModeTabText,
                              draft.costEntryMode === 'COST_BREAKDOWN' && styles.costModeTabTextActive,
                            ]}
                          >
                            Cost Breakdown
                          </Text>
                        </TouchableOpacity>
                      </View>

                      {draft.costEntryMode === 'COMPLETE_COST' ? (
                        <View style={{ marginTop: 8 }}>
                          <Text style={styles.fieldLabel}>Complete Vehicle Cost (₹) *</Text>
                          <View style={styles.costInputWrap}>
                            <Text style={styles.costCurrency}>₹</Text>
                            <TextInput
                              style={[styles.costInput, { fontSize: 15, paddingVertical: 10 }]}
                              keyboardType="number-pad"
                              placeholder="e.g. 25000"
                              placeholderTextColor="#94A3B8"
                              value={draft.completeCost}
                              onChangeText={(val) =>
                                updateOfferedVehicle(draft.key, {
                                  completeCost: val.replace(/[^0-9.]/g, ''),
                                })
                              }
                            />
                          </View>
                        </View>
                      ) : (
                        <View style={{ marginTop: 8 }}>
                          <Text style={{ fontSize: 11, color: '#64748B', marginBottom: 8 }}>
                            Select applicable charges and enter their amounts:
                          </Text>
                          <View style={{ gap: 8 }}>
                            {COST_FIELDS.map((cf) => {
                              const catKey = String(cf.key);
                              const isChecked = draft.selectedCategories.includes(catKey);
                              return (
                                <View key={catKey} style={styles.checkboxRow}>
                                  <TouchableOpacity
                                    style={{ flexDirection: 'row', alignItems: 'center', flex: 1, gap: 8 }}
                                    onPress={() => toggleCostCategory(draft.key, catKey)}
                                    activeOpacity={0.7}
                                  >
                                    <View style={[styles.checkboxBox, isChecked && styles.checkboxBoxChecked]}>
                                      {isChecked && <Check size={12} color="#FFFFFF" strokeWidth={3} />}
                                    </View>
                                    <Text style={{ fontSize: 12.5, fontWeight: isChecked ? '700' : '600', color: isChecked ? '#0F172A' : '#64748B' }}>
                                      {cf.label}
                                    </Text>
                                  </TouchableOpacity>
                                  {isChecked && (
                                    <View style={[styles.costInputWrap, { width: 130 }]}>
                                      <Text style={styles.costCurrency}>₹</Text>
                                      <TextInput
                                        style={styles.costInput}
                                        keyboardType="number-pad"
                                        placeholder="0"
                                        placeholderTextColor="#94A3B8"
                                        value={String(draft[cf.key] ?? '')}
                                        onChangeText={(val) =>
                                          updateOfferedVehicle(draft.key, {
                                            [cf.key]: val.replace(/[^0-9.]/g, ''),
                                          } as Partial<OfferedVehicleDraft>)
                                        }
                                      />
                                    </View>
                                  )}
                                </View>
                              );
                            })}
                          </View>
                        </View>
                      )}
                    </View>

                    <View style={styles.vehicleTotalBar}>
                      <Text style={styles.vehicleTotalLabel}>
                        Vehicle {idx + 1} Total ({draft.costEntryMode === 'COMPLETE_COST' ? 'Complete Cost' : 'Breakdown'})
                      </Text>
                      <Text style={styles.vehicleTotalValue}>{formatINR(total)}</Text>
                    </View>
                  </View>
                );
              })}
            </View>

            {/* Auto-Calculated Grand Total Card */}
            <View style={[styles.card, { borderColor: '#FED7AA', backgroundColor: '#FFF7ED' }]}>
              <View style={styles.cardHeader}>
                <DollarSign size={16} color="#F05A22" />
                <Text style={styles.cardHeaderText}>AUTO-CALCULATED QUOTATION TOTAL</Text>
              </View>

              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <Text style={{ fontSize: 13, color: '#475569', fontWeight: '600' }}>
                  Total Vehicles Offered
                </Text>
                <Text style={{ fontSize: 14, color: '#0F172A', fontWeight: '800' }}>
                  {totalVehiclesOffered} Vehicle(s) • {totalOfferedCapacityMt.toFixed(1)} MT
                </Text>
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <Text style={{ fontSize: 13, color: '#475569', fontWeight: '600' }}>
                  Total Taxes / GST Included
                </Text>
                <Text style={{ fontSize: 14, color: '#0F172A', fontWeight: '700' }}>
                  {formatINR(totalGstTax)}
                </Text>
              </View>

              <View style={{ paddingTop: 10, borderTopWidth: 1, borderTopColor: '#FED7AA', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ fontSize: 14, fontWeight: '800', color: '#9A3412' }}>
                  GRAND TOTAL QUOTATION
                </Text>
                <Text style={{ fontSize: 22, fontWeight: '900', color: '#F05A22' }}>
                  {formatINR(currentRateNum)}
                </Text>
              </View>

              {rateInWords ? (
                <View style={[styles.wordsBanner, { marginTop: 8 }]}>
                  <Text style={styles.wordsText}>🗣️ {rateInWords}</Text>
                  {ratePerMt !== null && (
                    <View style={styles.perMtBadge}>
                      <Text style={styles.perMtText}>≈ ₹{ratePerMt.toLocaleString('en-IN')}/MT</Text>
                    </View>
                  )}
                </View>
              ) : null}
            </View>

            {/* Transit Days + Collapsible More Quotation Options */}
            <View style={styles.card}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Clock size={16} color="#F05A22" />
                  <Text style={styles.cardHeaderText}>TRANSIT &amp; OPTIONS</Text>
                </View>
                <TouchableOpacity
                  style={styles.moreToggleBtn}
                  onPress={() => setShowMoreQuoteOptions((prev) => !prev)}
                >
                  <Text style={styles.moreToggleText}>
                    {showMoreQuoteOptions ? 'Hide More Options ▲' : 'More Options ▼'}
                  </Text>
                </TouchableOpacity>
              </View>

              <View>
                <Text style={styles.fieldLabel}>Estimated Transit Days *</Text>
                <TextInput
                  style={styles.compactInput}
                  placeholder="e.g. 3"
                  placeholderTextColor="#94A3B8"
                  value={transitDays}
                  onChangeText={setTransitDays}
                  keyboardType="number-pad"
                  maxLength={2}
                />
              </View>

              {showMoreQuoteOptions && (
                <View style={{ marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#E2E8F0', gap: 10 }}>
                  <View style={styles.twoColRow}>
                    <View style={styles.halfCol}>
                      <Text style={styles.fieldLabel}>Quote Validity (Days)</Text>
                      <TextInput
                        style={styles.compactInput}
                        placeholder="3"
                        placeholderTextColor="#94A3B8"
                        value={validUntilDays}
                        onChangeText={setValidUntilDays}
                        keyboardType="number-pad"
                        maxLength={2}
                      />
                    </View>
                    <View style={styles.halfCol}>
                      <Text style={styles.fieldLabel}>Est. Pickup Date</Text>
                      <TextInput
                        style={styles.compactInput}
                        placeholder="e.g. Tomorrow"
                        placeholderTextColor="#94A3B8"
                        value={estimatedPickupDate}
                        onChangeText={setEstimatedPickupDate}
                      />
                    </View>
                  </View>

                  <View>
                    <Text style={styles.fieldLabel}>Est. Delivery Date</Text>
                    <TextInput
                      style={styles.compactInput}
                      placeholder="e.g. 08 Dec"
                      placeholderTextColor="#94A3B8"
                      value={estimatedDeliveryDate}
                      onChangeText={setEstimatedDeliveryDate}
                    />
                  </View>

                  {!loadingFleet && drivers.length > 0 && (
                    <View>
                      <Text style={styles.fieldLabel}>Assign Primary Driver (Optional)</Text>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pillsScroll}>
                        {drivers.map((d) => {
                          const isSel = selectedDriverId === d.id;
                          return (
                            <TouchableOpacity
                              key={d.id}
                              style={[styles.fleetPill, isSel && styles.fleetPillActive]}
                              onPress={() => setSelectedDriverId(d.id)}
                            >
                              <Users size={12} color={isSel ? '#FFFFFF' : '#F05A22'} />
                              <Text style={[styles.fleetPillText, isSel && styles.fleetPillTextActive]}>
                                {d.fullName}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </ScrollView>
                    </View>
                  )}

                  <View>
                    <Text style={styles.fieldLabel}>Additional Terms / Remarks</Text>
                    <TextInput
                      style={styles.textArea}
                      placeholder="Terms of carriage, detention allowance, tarpaulin guarantee..."
                      placeholderTextColor="#94A3B8"
                      value={remarks}
                      onChangeText={setRemarks}
                      multiline
                      numberOfLines={3}
                    />
                  </View>
                </View>
              )}
            </View>

            {/* Compliance Guarantee */}
            <View style={styles.guaranteeBox}>
              <ShieldCheck size={16} color="#10B981" />
              <Text style={styles.guaranteeText}>
                TRUCKS Fast-Settlement: Carrier payment released upon verified digital POD submission.
              </Text>
            </View>

            {/* Submit Action */}
            <TouchableOpacity
              style={[styles.goldBtn, loading && styles.goldBtnDisabled]}
              onPress={handleInitiateSubmit}
              disabled={loading}
              activeOpacity={0.85}
            >
              <Text style={styles.goldBtnText}>Review & Submit Quotation</Text>
              <ArrowRight size={18} color="#FFFFFF" strokeWidth={2.5} />
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* THE TRUCKX Themed Quotation Submission Confirmation Modal */}
      <Modal
        visible={confirmModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!loading) setConfirmModalOpen(false);
        }}
      >
        <View style={styles.modalOverlay}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => {
              if (!loading) setConfirmModalOpen(false);
            }}
          />
          <View style={styles.confirmModalCard}>
            <View style={styles.confirmModalHeader}>
              <View style={styles.confirmIconWrap}>
                <DollarSign size={22} color="#F05A22" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.confirmModalTitle}>Confirm Freight Quotation</Text>
                <Text style={styles.confirmModalSub}>THE TRUCKX Commercial Rate Commitment</Text>
              </View>
            </View>

            <ScrollView
              style={styles.confirmScrollArea}
              contentContainerStyle={{ paddingBottom: 6 }}
              showsVerticalScrollIndicator={true}
              nestedScrollEnabled={true}
            >
              {/* 1. Complete RFQ Reference & Route Details */}
              <View style={styles.confirmDetailsBlock}>
                <View style={styles.confirmRefHeader}>
                  <Text style={styles.confirmRowLabel}>RFQ Reference ID</Text>
                  <Text style={styles.confirmRefCode}>{displayReqCode}</Text>
                </View>

                <View style={styles.confirmRouteSection}>
                  <View style={styles.confirmRouteRow}>
                    <View style={styles.confirmDotCol}>
                      <View style={styles.confirmPickupDot} />
                      <View style={styles.confirmRouteLine} />
                    </View>
                    <View style={{ flex: 1, paddingBottom: 10 }}>
                      <Text style={styles.confirmRoutePickupLbl}>PICKUP LOCATION</Text>
                      <Text style={styles.confirmRouteAddress}>{fullPickupAddress}</Text>
                    </View>
                  </View>

                  <View style={styles.confirmRouteRow}>
                    <View style={styles.confirmDotCol}>
                      <MapPin size={14} color="#0284C7" strokeWidth={2.5} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.confirmRouteDropLbl}>DESTINATION LOCATION</Text>
                      <Text style={styles.confirmRouteAddress}>{fullDestinationAddress}</Text>
                    </View>
                  </View>
                </View>

                {/* 2. Vehicle, Quantity & Load Specifications */}
                <View style={styles.confirmSpecsSection}>
                  <View style={styles.confirmSpecRow}>
                    <Text style={styles.confirmRowLabel}>Vehicles Required</Text>
                    <Text style={styles.confirmSpecVal}>
                      {reqVehiclesCount} × {reqVehicleType}
                    </Text>
                  </View>
                  <View style={styles.confirmSpecRow}>
                    <Text style={styles.confirmRowLabel}>Cargo & Total Load</Text>
                    <Text style={styles.confirmSpecVal}>
                      {activeReq.materialType || 'Industrial Cargo'} • {capacityMt} MT
                    </Text>
                  </View>
                  <View style={styles.confirmSpecRow}>
                    <Text style={styles.confirmRowLabel}>Load Per Vehicle</Text>
                    <Text style={styles.confirmSpecVal}>
                      {loadPerVehicleMt > 0 ? `${loadPerVehicleMt} MT / Vehicle` : `${capacityMt} MT`}
                    </Text>
                  </View>
                </View>

                <View style={styles.confirmSpecialBox}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 3 }}>
                    <AlertTriangle size={12} color="#B45309" />
                    <Text style={styles.confirmSpecialTitle}>SPECIAL REQUIREMENTS</Text>
                  </View>
                  <Text style={styles.confirmSpecialText}>
                    {specialReqsText || 'Standard freight handling — No special instructions'}
                  </Text>
                </View>
              </View>

              {/* 3. Offered Vehicles & Cost Breakdown Summary */}
              <View style={styles.confirmBidBlock}>
                <Text style={{ fontSize: 11, fontWeight: '800', color: '#F05A22', textTransform: 'uppercase', marginBottom: 8 }}>
                  Offered Vehicles ({totalVehiclesOffered} Vehicle{totalVehiclesOffered !== 1 ? 's' : ''})
                </Text>

                {vehicleMatches.map(({ draft, match, total }, idx) => (
                  <View key={draft.key} style={styles.confirmVehCard}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                      <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#0F172A' }}>
                        Vehicle {idx + 1} • {draft.registrationNumber || 'No Reg'}
                      </Text>
                      <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#F05A22' }}>
                        {formatINR(total)}
                      </Text>
                    </View>
                    <Text style={{ fontSize: 11, color: '#475569', marginBottom: 4 }}>
                      {draft.vehicleType || 'Vehicle'} • {draft.capacityMt || 0} MT • {draft.availabilityStatus.replace(/_/g, ' ')} • Match: {match.status === 'DOES_NOT_MATCH' ? 'NOT MATCHED' : match.status.replace(/_/g, ' ')}
                    </Text>
                    <Text style={{ fontSize: 11, fontWeight: '700', color: '#0F172A', marginBottom: 4 }}>
                      Cost Type: {draft.costEntryMode === 'COMPLETE_COST' ? 'Complete Cost' : 'Cost Breakdown'}
                    </Text>
                    {draft.costEntryMode === 'COST_BREAKDOWN' && (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                        {COST_FIELDS.filter(
                          (cf) =>
                            draft.selectedCategories.includes(String(cf.key)) &&
                            parseCost(String(draft[cf.key] || '0')) > 0
                        ).map((cf) => (
                          <Text key={cf.key} style={styles.confirmCostChip}>
                            {cf.label}: {formatINR(parseCost(String(draft[cf.key] || '0')))}
                          </Text>
                        ))}
                      </View>
                    )}
                  </View>
                ))}

                <View style={[styles.confirmRow, { marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#E2E8F0' }]}>
                  <Text style={styles.confirmRowLabel}>Grand Total Quotation</Text>
                  <Text style={styles.confirmRateVal}>{formatINR(currentRateNum)}</Text>
                </View>
                {rateInWords ? (
                  <Text style={styles.confirmRateWords}>{rateInWords}</Text>
                ) : null}
                <View style={styles.confirmRow}>
                  <Text style={styles.confirmRowLabel}>Total GST / Taxes</Text>
                  <Text style={styles.confirmRowVal}>{formatINR(totalGstTax)}</Text>
                </View>
                <View style={styles.confirmRow}>
                  <Text style={styles.confirmRowLabel}>Estimated Transit</Text>
                  <Text style={styles.confirmRowVal}>{transitDays} Business Days</Text>
                </View>
                <View style={styles.confirmRow}>
                  <Text style={styles.confirmRowLabel}>Quotation Validity</Text>
                  <Text style={styles.confirmRowVal}>{validUntilDays || '3'} Days</Text>
                </View>
                {estimatedPickupDate.trim() || estimatedDeliveryDate.trim() ? (
                  <View style={styles.confirmRow}>
                    <Text style={styles.confirmRowLabel}>Pickup / Delivery Est.</Text>
                    <Text style={styles.confirmRowVal}>
                      {estimatedPickupDate.trim() || 'TBD'} → {estimatedDeliveryDate.trim() || 'TBD'}
                    </Text>
                  </View>
                ) : null}
                {remarks.trim() ? (
                  <View style={[styles.confirmRow, { alignItems: 'flex-start' }]}>
                    <Text style={styles.confirmRowLabel}>Vendor Remarks</Text>
                    <Text style={[styles.confirmRowVal, { flex: 1, textAlign: 'right', marginLeft: 12 }]}>
                      {remarks.trim()}
                    </Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.confirmNoticeBox}>
                <ShieldCheck size={14} color="#10B981" />
                <Text style={styles.confirmNoticeText}>
                  Your quotation rate will be submitted directly to client and compliance desk.
                </Text>
              </View>

              {submitError ? (
                <View style={styles.submitErrorBox}>
                  <Text style={styles.submitErrorTitle}>Submission Failed</Text>
                  <Text style={styles.submitErrorText}>{submitError}</Text>
                </View>
              ) : null}
            </ScrollView>

            {/* Action Buttons */}
            <View style={styles.confirmActionsRow}>
              <TouchableOpacity
                style={styles.cancelModalBtn}
                onPress={() => {
                  setSubmitError(null);
                  setConfirmModalOpen(false);
                }}
                disabled={loading}
              >
                <Text style={styles.cancelModalText}>Edit Quotation</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.submitModalBtn, loading && styles.submitModalBtnDisabled]}
                onPress={handleConfirmedSubmit}
                disabled={loading}
                activeOpacity={0.85}
              >
                {loading ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Text style={styles.submitModalText}>
                      {submitError ? 'Retry Submission' : 'Confirm & Submit Freight Quotation'}
                    </Text>
                    <ArrowRight size={16} color="#FFFFFF" strokeWidth={2.5} />
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  keyboardView: {
    flex: 1,
  },
  scrollContainer: {
    flexGrow: 1,
    paddingBottom: 40,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  headerTextWrap: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  headerSubtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  contentWrap: {
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  headingWrap: {
    alignItems: 'center',
    marginBottom: 12,
  },
  titleText: {
    fontSize: 22,
    fontWeight: '800',
    color: '#172B4D',
    marginBottom: 4,
    textAlign: 'center',
  },
  goldText: {
    color: '#F05A22',
  },
  subText: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 17,
  },
  summaryBox: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#FDBA74',
    borderRadius: 10,
    padding: 10,
    alignItems: 'center',
    marginBottom: 14,
  },
  summaryRoute: {
    color: '#F05A22',
    fontSize: 12,
    fontWeight: '700',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
    marginBottom: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  cardHeaderText: {
    color: '#F05A22',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  fieldGroup: {
    marginBottom: 12,
  },
  fieldLabel: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '600',
    marginBottom: 6,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 48,
  },
  currencyPrefix: {
    color: '#F05A22',
    fontSize: 18,
    fontWeight: '800',
    marginRight: 6,
  },
  inputBold: {
    flex: 1,
    color: '#172B4D',
    fontSize: 18,
    fontWeight: '800',
  },
  inputIcon: {
    marginRight: 8,
  },
  input: {
    flex: 1,
    color: '#172B4D',
    fontSize: 14,
  },
  daysSuffix: {
    color: '#64748B',
    fontSize: 12,
    fontWeight: '600',
  },
  hintText: {
    color: '#64748B',
    fontSize: 10,
    marginTop: 4,
  },
  wordsBanner: {
    marginTop: 8,
    marginBottom: 4,
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FDBA74',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  wordsText: {
    color: '#F05A22',
    fontSize: 11,
    fontWeight: '700',
    flex: 1,
  },
  perMtBadge: {
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  perMtText: {
    color: '#34D399',
    fontSize: 10,
    fontWeight: '800',
  },
  stepperRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 8,
  },
  stepperBtn: {
    flex: 1,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 40,
  },
  stepperText: {
    color: '#F05A22',
    fontSize: 11,
    fontWeight: '700',
  },
  pillsScroll: {
    flexDirection: 'row',
    marginTop: 4,
  },
  fleetPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginRight: 8,
  },
  fleetPillActive: {
    backgroundColor: '#F05A22',
    borderColor: '#F05A22',
  },
  fleetPillText: {
    color: '#172B4D',
    fontSize: 11,
    fontWeight: '600',
  },
  fleetPillTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  textArea: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    padding: 10,
    color: '#172B4D',
    fontSize: 12,
    height: 70,
    textAlignVertical: 'top',
  },
  guaranteeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.25)',
    borderRadius: 10,
    padding: 12,
    marginBottom: 16,
  },
  guaranteeText: {
    flex: 1,
    color: '#A7F3D0',
    fontSize: 11,
    lineHeight: 16,
  },
  goldBtn: {
    backgroundColor: '#F05A22',
    height: 54,
    borderRadius: 27,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: '#F05A22',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 4,
  },
  goldBtnDisabled: {
    opacity: 0.5,
  },
  goldBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  confirmModalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    width: '100%',
    maxWidth: 440,
    maxHeight: '88%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 10,
  },
  confirmScrollArea: {
    width: '100%',
    maxHeight: Dimensions.get('window').height * 0.56,
    marginBottom: 12,
  },
  confirmModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  confirmIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FFF7ED',
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmModalTitle: {
    fontSize: 16.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  confirmModalSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  confirmDetailsBlock: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 13,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  confirmRefHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    paddingBottom: 10,
    marginBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  confirmRefCode: {
    fontSize: 12,
    fontWeight: '800',
    color: '#0F172A',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  confirmRouteSection: {
    marginBottom: 10,
  },
  confirmRouteRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
  },
  confirmDotCol: {
    width: 16,
    alignItems: 'center',
    paddingTop: 3,
  },
  confirmPickupDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#F05A22',
  },
  confirmRouteLine: {
    width: 2,
    minHeight: 18,
    flex: 1,
    backgroundColor: '#CBD5E1',
    marginVertical: 2,
  },
  confirmRoutePickupLbl: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#EA580C',
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  confirmRouteDropLbl: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#0284C7',
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  confirmRouteAddress: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#0F172A',
    lineHeight: 17,
  },
  confirmSpecsSection: {
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    gap: 6,
  },
  confirmSpecRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  confirmSpecVal: {
    flex: 1,
    textAlign: 'right',
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
    lineHeight: 17,
  },
  confirmSpecialBox: {
    marginTop: 10,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 8,
    padding: 9,
  },
  confirmSpecialTitle: {
    fontSize: 10,
    fontWeight: '800',
    color: '#B45309',
    letterSpacing: 0.4,
  },
  confirmSpecialText: {
    fontSize: 11.5,
    color: '#92400E',
    fontWeight: '600',
    lineHeight: 16,
  },
  confirmBidBlock: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 13,
    marginBottom: 12,
    borderWidth: 1.5,
    borderColor: '#FED7AA',
  },
  confirmRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  confirmRowLabel: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '600',
  },
  confirmRowVal: {
    fontSize: 12.5,
    color: '#0F172A',
    fontWeight: '700',
  },
  confirmRateVal: {
    fontSize: 18,
    color: '#F05A22',
    fontWeight: '800',
  },
  confirmRateWords: {
    fontSize: 11,
    color: '#64748B',
    fontStyle: 'italic',
    marginBottom: 4,
    textAlign: 'right',
  },
  confirmNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
    borderRadius: 10,
    padding: 10,
    marginBottom: 10,
  },
  confirmNoticeText: {
    flex: 1,
    fontSize: 11,
    color: '#047857',
    lineHeight: 15,
  },
  submitErrorBox: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 10,
    padding: 12,
    marginBottom: 14,
  },
  submitErrorTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#B91C1C',
    marginBottom: 3,
  },
  submitErrorText: {
    fontSize: 12,
    color: '#DC2626',
    lineHeight: 17,
  },
  confirmActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  cancelModalBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelModalText: {
    color: '#475569',
    fontSize: 13,
    fontWeight: '700',
  },
  submitModalBtn: {
    flex: 1.5,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#F05A22',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  submitModalBtnDisabled: {
    opacity: 0.6,
  },
  submitModalText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  addVehicleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F05A22',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  addVehicleBtnText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  matchBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  matchBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  removeVehBtn: {
    padding: 5,
    borderRadius: 6,
    backgroundColor: '#FEF2F2',
  },
  matchCompareBox: {
    padding: 8,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 10,
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 8,
  },
  halfCol: {
    flex: 1,
  },
  compactInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
  },
  availChip: {
    paddingHorizontal: 7,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
  },
  availChipActive: {
    backgroundColor: '#F05A22',
    borderColor: '#F05A22',
  },
  availChipText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#475569',
  },
  availChipTextActive: {
    color: '#FFFFFF',
  },
  costGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  costGridItem: {
    flexBasis: '47%',
    flexGrow: 1,
  },
  costFieldLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#475569',
    marginBottom: 3,
  },
  costInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    paddingHorizontal: 8,
  },
  costCurrency: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
    marginRight: 4,
  },
  costInput: {
    flex: 1,
    paddingVertical: 6,
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  vehicleTotalBar: {
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  vehicleTotalLabel: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  vehicleTotalValue: {
    fontSize: 15,
    fontWeight: '900',
    color: '#F05A22',
  },
  confirmVehCard: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    padding: 8,
    marginBottom: 6,
  },
  confirmCostChip: {
    fontSize: 10,
    fontWeight: '600',
    color: '#334155',
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  limitBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 8,
    padding: 10,
    marginBottom: 12,
  },
  limitBannerText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '700',
    color: '#92400E',
  },
  costModeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  costModeTab: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
  },
  costModeTabActive: {
    backgroundColor: '#F05A22',
    borderColor: '#F05A22',
  },
  costModeTabText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  costModeTabTextActive: {
    color: '#FFFFFF',
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 4,
  },
  checkboxBox: {
    width: 18,
    height: 18,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxBoxChecked: {
    backgroundColor: '#F05A22',
    borderColor: '#F05A22',
  },
  moreToggleBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreToggleText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#334155',
  },
});
