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
} from 'lucide-react-native';
import { vendorService } from '../../../services/vendorService';
import { formatINR, numberToIndianWords } from '../../../utils/formatters';

interface VendorSubmitQuotationScreenProps {
  vendorId: string;
  requirement: any;
  onBack: () => void;
  onSubmitSuccess: (data: { quotationId: string; quotedRate: number; transitDays: number }) => void;
}

export const VendorSubmitQuotationScreen: React.FC<VendorSubmitQuotationScreenProps> = ({
  vendorId,
  requirement,
  onBack,
  onSubmitSuccess,
}) => {
  const [quotedRate, setQuotedRate] = useState('');
  const [transitDays, setTransitDays] = useState('');
  const [remarks, setRemarks] = useState('');

  const [vehicles, setVehicles] = useState<any[]>([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | undefined>(undefined);

  const [drivers, setDrivers] = useState<any[]>([]);
  const [selectedDriverId, setSelectedDriverId] = useState<string | undefined>(undefined);

  const [loading, setLoading] = useState(false);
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
          const verified = vList.find((v: any) => v.verificationStatus === 'APPROVED' || v.status === 'ACTIVE');
          if (verified?.id) setSelectedVehicleId(verified.id);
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
    activeReq.requirementCode || activeReq.requirement_code || activeReq.id || 'TRUCKX-REQ';
  const fullPickupAddress =
    buildFullAddress(
      activeReq.pickupAddress,
      activeReq.pickupCity,
      activeReq.pickupState,
      activeReq.pickupPincode
    ) || 'Pickup Address Not Specified';
  const fullDestinationAddress =
    buildFullAddress(
      activeReq.destinationAddress,
      activeReq.destinationCity,
      activeReq.destinationState,
      activeReq.destinationPincode
    ) || 'Destination Address Not Specified';
  const reqVehiclesCount = Number(activeReq.vehiclesCount || activeReq.vehicleCount) || 1;
  const reqVehicleType = activeReq.vehicleType || 'Commercial Carrier';
  const capacityMt = activeReq.requiredCapacityMt ? parseFloat(activeReq.requiredCapacityMt) : 0;
  const loadPerVehicleMt =
    capacityMt > 0 && reqVehiclesCount > 0 ? +(capacityMt / reqVehiclesCount).toFixed(2) : 0;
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

  const adjustRate = (delta: number) => {
    const current = parseFloat(quotedRate.replace(/[^0-9.]/g, '')) || 0;
    const next = Math.max(1000, current + delta);
    setQuotedRate(next.toString());
  };

  const currentRateNum = parseFloat(quotedRate.replace(/[^0-9.]/g, '')) || 0;
  const rateInWords = currentRateNum > 0 ? numberToIndianWords(currentRateNum) : '';
  const ratePerMt = capacityMt > 0 && currentRateNum > 0 ? Math.round(currentRateNum / capacityMt) : null;

  const handleInitiateSubmit = () => {
    const rateNum = parseFloat(quotedRate.replace(/[^0-9.]/g, ''));
    if (!rateNum || rateNum < 1000) {
      Alert.alert('Required Rate', 'Please enter a valid quoted freight rate (min ₹1,000).');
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
    const rateNum = parseFloat(quotedRate.replace(/[^0-9.]/g, ''));
    const daysNum = parseInt(transitDays, 10);

    setSubmitError(null);
    setLoading(true);
    try {
      const res = await vendorService.submitQuotation({
        vendorId,
        requirementId: requirement.id,
        vehicleId: selectedVehicleId,
        driverId: selectedDriverId,
        quotedRate: rateNum,
        transitDays: daysNum,
        remarks: remarks.trim(),
      });

      if (res.success) {
        setSubmitError(null);
        setConfirmModalOpen(false);
        onSubmitSuccess({
          quotationId: res.quotationId,
          quotedRate: rateNum,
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
        <ScrollView contentContainerStyle={styles.scrollContainer} bounces={false}>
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

            {/* Complete Blind-Bidding RFQ Summary Card (Always accessible while quoting) */}
            <View style={[styles.card, { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0', marginBottom: 14 }]}>
              <View style={[styles.cardHeader, { marginBottom: 10 }]}>
                <FileText size={16} color="#F05A22" />
                <Text style={styles.cardHeaderText}>
                  RFQ DETAILS • {displayReqCode}
                </Text>
              </View>

              <View style={{ gap: 10 }}>
                <View>
                  <Text style={{ fontSize: 10, fontWeight: '800', color: '#F05A22', textTransform: 'uppercase' }}>
                    Pickup Location / Address
                  </Text>
                  <Text style={{ fontSize: 13, fontWeight: '600', color: '#0F172A', marginTop: 2, lineHeight: 18 }}>
                    {fullPickupAddress}
                  </Text>
                </View>

                <View>
                  <Text style={{ fontSize: 10, fontWeight: '800', color: '#2563EB', textTransform: 'uppercase' }}>
                    Destination Location / Address
                  </Text>
                  <Text style={{ fontSize: 13, fontWeight: '600', color: '#0F172A', marginTop: 2, lineHeight: 18 }}>
                    {fullDestinationAddress}
                  </Text>
                </View>

                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#E2E8F0' }}>
                  <Text style={{ fontSize: 12, color: '#334155', fontWeight: '600' }}>
                    Vehicles: {reqVehiclesCount} × {reqVehicleType}
                  </Text>
                  <Text style={{ fontSize: 12, color: '#334155', fontWeight: '600' }}>
                    Load: {capacityMt} MT Total
                    {loadPerVehicleMt > 0 ? ` (${loadPerVehicleMt} MT/veh)` : ''}
                  </Text>
                  <Text style={{ fontSize: 12, color: '#334155', fontWeight: '600' }}>
                    Cargo: {activeReq.materialType || 'Industrial Cargo'}
                    {activeReq.packagingType ? ` (${activeReq.packagingType})` : ''}
                  </Text>
                </View>

                {specialReqsText ? (
                  <View style={{ backgroundColor: '#FFF7ED', padding: 9, borderRadius: 8, borderWidth: 1, borderColor: '#FED7AA' }}>
                    <Text style={{ fontSize: 11.5, color: '#9A3412', fontWeight: '700', lineHeight: 17 }}>
                      Special Requirements: {specialReqsText}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>

            {/* Rate & Transit Form */}
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <DollarSign size={16} color="#F05A22" />
                <Text style={styles.cardHeaderText}>COMMERCIAL FREIGHT RATE *</Text>
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Total Quoted Carrier Rate (₹) *</Text>
                <View style={styles.inputWrap}>
                  <Text style={styles.currencyPrefix}>₹</Text>
                  <TextInput
                    style={styles.inputBold}
                    placeholder="e.g. 38500"
                    placeholderTextColor="#94A3B8"
                    value={quotedRate}
                    onChangeText={setQuotedRate}
                    keyboardType="number-pad"
                  />
                </View>

                {/* Indian Currency Words Visualizer */}
                {rateInWords ? (
                  <View style={styles.wordsBanner}>
                    <Text style={styles.wordsText}>🗣️ {rateInWords}</Text>
                    {ratePerMt !== null && (
                      <View style={styles.perMtBadge}>
                        <Text style={styles.perMtText}>≈ ₹{ratePerMt.toLocaleString('en-IN')}/MT</Text>
                      </View>
                    )}
                  </View>
                ) : null}

                {/* Quick Stepper Chips */}
                <View style={styles.stepperRow}>
                  <TouchableOpacity
                    style={styles.stepperBtn}
                    onPress={() => adjustRate(-1000)}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.stepperText}>- ₹1,000</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.stepperBtn}
                    onPress={() => adjustRate(-500)}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.stepperText}>- ₹500</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.stepperBtn}
                    onPress={() => adjustRate(500)}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.stepperText}>+ ₹500</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.stepperBtn}
                    onPress={() => adjustRate(1000)}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.stepperText}>+ ₹1,000</Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.hintText}>Inclusive of all road taxes, tolls & transit fuel.</Text>
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Estimated Transit Duration (Days) *</Text>
                <View style={styles.inputWrap}>
                  <Clock size={16} color="#6B7280" style={styles.inputIcon} />
                  <TextInput
                    style={styles.input}
                    placeholder="e.g. 3"
                    placeholderTextColor="#94A3B8"
                    value={transitDays}
                    onChangeText={setTransitDays}
                    keyboardType="number-pad"
                    maxLength={2}
                  />
                  <Text style={styles.daysSuffix}>Days</Text>
                </View>
              </View>
            </View>

            {/* Fleet & Driver Pre-Allocation */}
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Truck size={16} color="#F05A22" />
                <Text style={styles.cardHeaderText}>PROPOSED LORRY & DRIVER (OPTIONAL)</Text>
              </View>

              {loadingFleet ? (
                <ActivityIndicator size="small" color="#F05A22" />
              ) : (
                <>
                  {vehicles.length > 0 && (
                    <View style={styles.fieldGroup}>
                      <Text style={styles.fieldLabel}>Assign Commercial Vehicle</Text>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pillsScroll}>
                        {vehicles.map((v) => {
                          const isSel = selectedVehicleId === v.id;
                          return (
                            <TouchableOpacity
                              key={v.id}
                              style={[styles.fleetPill, isSel && styles.fleetPillActive]}
                              onPress={() => setSelectedVehicleId(v.id)}
                            >
                              <Truck size={12} color={isSel ? '#FFFFFF' : '#F05A22'} />
                              <Text style={[styles.fleetPillText, isSel && styles.fleetPillTextActive]}>
                                {v.registrationNumber} ({v.vehicleType})
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </ScrollView>
                    </View>
                  )}

                  {drivers.length > 0 && (
                    <View style={styles.fieldGroup}>
                      <Text style={styles.fieldLabel}>Assign Verified Driver</Text>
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
                </>
              )}
            </View>

            {/* Remarks / Terms */}
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <FileText size={16} color="#F05A22" />
                <Text style={styles.cardHeaderText}>ADDITIONAL TERMS / NOTES</Text>
              </View>

              <View style={styles.fieldGroup}>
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

              {/* 3. Commercial Quotation Commitment */}
              <View style={styles.confirmBidBlock}>
                <View style={styles.confirmRow}>
                  <Text style={styles.confirmRowLabel}>Quoted Freight Rate</Text>
                  <Text style={styles.confirmRateVal}>{formatINR(currentRateNum)}</Text>
                </View>
                {rateInWords ? (
                  <Text style={styles.confirmRateWords}>{rateInWords}</Text>
                ) : null}
                <View style={styles.confirmRow}>
                  <Text style={styles.confirmRowLabel}>Estimated Transit</Text>
                  <Text style={styles.confirmRowVal}>{transitDays} Business Days</Text>
                </View>
                {remarks.trim() ? (
                  <View style={[styles.confirmRow, { alignItems: 'flex-start' }]}>
                    <Text style={styles.confirmRowLabel}>Remarks</Text>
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
                <Text style={styles.cancelModalText}>Cancel</Text>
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
                      {submitError ? 'Retry Submission' : 'Confirm & Submit'}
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
});
