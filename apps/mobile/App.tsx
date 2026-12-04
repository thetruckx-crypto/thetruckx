import React, { useState, useEffect, useRef, useCallback } from 'react';
import { View, StyleSheet, Alert, Text, TouchableOpacity, AppState, AppStateStatus, BackHandler } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { Clock, X } from 'lucide-react-native';
import {
  ScreenId,
  MobileRole,
  ClientProfileFormData,
  AppNotificationItem,
  TransportRequirementDraft,
} from './src/types';
import { authService, AuthSessionData } from './src/services/authService';
import {
  clientService,
  ClientBusinessDetails,
  ClientDocumentItem,
  SavedAddressItem,
} from './src/services/clientService';
import { vendorService } from './src/services/vendorService';
import { driverService } from './src/services/driverService';
import { mobileNotificationService, showSystemPushNotification } from './src/services/notificationService';
import { supabase } from './src/supabase';

// The Common Screen Components
import { SplashScreen } from './src/screens/common/onboarding/SplashScreen'; // 01. Splash
import { OnboardingScreen } from './src/screens/common/onboarding/OnboardingScreen'; // 02. Onboarding
import { LoginScreen } from './src/screens/auth/login/LoginScreen'; // 03. Login
import { RegistrationScreen } from './src/screens/auth/registration/RegistrationScreen'; // 04. Registration
import { OtpScreen } from './src/screens/auth/otp/OtpScreen'; // 05. OTP Verification
import { RegistrationStatusScreen } from './src/screens/auth/registration/RegistrationStatusScreen'; // 11. Registration & Account Status (Screen 6)
import { WelcomeToNeclScreen } from './src/screens/common/onboarding/WelcomeToNeclScreen';
import { ProfileScreen } from './src/screens/common/profile/ProfileScreen'; // 12. Profile
import { EditProfileScreen } from './src/screens/common/profile/EditProfileScreen'; // 13. Edit Profile
import { NotificationsScreen } from './src/screens/common/notifications/NotificationsScreen'; // 14. Notifications (Screen 25)
import { NotificationDetailsScreen } from './src/screens/common/notifications/NotificationDetailsScreen'; // 15. Notification Details
import { SettingsScreen } from './src/screens/common/settings/SettingsScreen'; // 16. Settings
import { HelpSupportScreen } from './src/screens/common/settings/HelpSupportScreen'; // 17. Help & Support (Screen 26)

// Role Specific Onboarding Screens
import { DriverOnboardingScreen } from './src/screens/driver/registration/DriverOnboardingScreen';

// Client Module Screens (1 through 24)
import { ClientProfileSetupScreen } from './src/screens/client/onboarding/ClientProfileSetupScreen'; // Screen 1
import { ClientBusinessDetailsScreen } from './src/screens/client/onboarding/ClientBusinessDetailsScreen'; // Screen 2
import { ClientDocumentUploadScreen } from './src/screens/client/onboarding/ClientDocumentUploadScreen'; // Screen 3
import { ClientRegistrationReviewScreen } from './src/screens/client/onboarding/ClientRegistrationReviewScreen'; // Screen 4
import { ClientRegistrationConfirmationScreen } from './src/screens/client/onboarding/ClientRegistrationConfirmationScreen'; // Screen 5
import { ClientDashboardScreen } from './src/screens/client/dashboard/ClientDashboardScreen'; // Screen 7
import { CreateTransportRequirementScreen } from './src/screens/client/requirements/CreateTransportRequirementScreen'; // Screen 8
import { CargoDetailsScreen } from './src/screens/client/requirements/CargoDetailsScreen'; // Screen 9
import { PickupDeliveryDetailsScreen } from './src/screens/client/requirements/PickupDeliveryDetailsScreen'; // Screen 10
import { RequirementReviewScreen } from './src/screens/client/requirements/RequirementReviewScreen'; // Screen 11
import { RequirementConfirmationScreen } from './src/screens/client/requirements/RequirementConfirmationScreen'; // Screen 12
import { MyRequirementsScreen } from './src/screens/client/requirements/MyRequirementsScreen'; // Screen 13
import { RequirementDetailsScreen } from './src/screens/client/requirements/RequirementDetailsScreen'; // Screen 14
import { QuotationsListScreen } from './src/screens/client/quotations/QuotationsListScreen'; // Screen 15
import { QuotationComparisonScreen } from './src/screens/client/quotations/QuotationComparisonScreen'; // Screen 16
import { QuotationDetailsScreen } from './src/screens/client/quotations/QuotationDetailsScreen'; // Screen 17
import { BookingConfirmationScreen } from './src/screens/client/bookings/BookingConfirmationScreen'; // Screen 18
import { MyBookingsScreen } from './src/screens/client/bookings/MyBookingsScreen'; // Screen 19
import { MyShipmentsScreen } from './src/screens/client/shipments/MyShipmentsScreen'; // Dedicated Shipments Screen
import { BookingDetailsScreen } from './src/screens/client/bookings/BookingDetailsScreen'; // Screen 20
import { ShipmentTrackingScreen } from './src/screens/client/shipments/ShipmentTrackingScreen'; // Screen 21
import { ShipmentDocumentsScreen } from './src/screens/client/shipments/ShipmentDocumentsScreen'; // Screen 22
import { ProofOfDeliveryScreen } from './src/screens/client/shipments/ProofOfDeliveryScreen'; // Screen 23
import { SavedAddressesScreen } from './src/screens/common/profile/SavedAddressesScreen'; // Screen 24
import { ClientBottomNavBar, ClientNavTab } from './src/components/ClientBottomNavBar';
import { DriverBottomNavBar, DriverNavTab } from './src/components/DriverBottomNavBar';
import { VendorBottomNavBar, VendorNavTab } from './src/components/VendorBottomNavBar';

// Phase 3: Vendor Registration & Verification Screens (1-11)
import { VendorRegistrationScreen } from './src/screens/vendor/registration/VendorRegistrationScreen'; // Screen 1
import { VendorBusinessInfoScreen } from './src/screens/vendor/registration/VendorBusinessInfoScreen'; // Screen 2
import { VendorAddressContactScreen } from './src/screens/vendor/registration/VendorAddressContactScreen'; // Screen 3
import { VendorOperatingLocationsScreen } from './src/screens/vendor/registration/VendorOperatingLocationsScreen'; // Screen 4
import { VendorFleetInfoScreen } from './src/screens/vendor/registration/VendorFleetInfoScreen'; // Screen 5
import { VendorTransportServicesScreen } from './src/screens/vendor/registration/VendorTransportServicesScreen'; // Screen 6
import { VendorDocumentUploadScreen } from './src/screens/vendor/registration/VendorDocumentUploadScreen'; // Screen 7
import { VendorApplicationReviewScreen } from './src/screens/vendor/registration/VendorApplicationReviewScreen'; // Screen 8
import { VendorSubmissionConfirmationScreen } from './src/screens/vendor/registration/VendorSubmissionConfirmationScreen'; // Screen 9
import { VendorVerificationStatusScreen } from './src/screens/vendor/registration/VendorVerificationStatusScreen'; // Screen 10
import { VendorDocumentCorrectionScreen } from './src/screens/vendor/registration/VendorDocumentCorrectionScreen'; // Screen 11

// Phase 3: Vendor Operations Screens (12-28)
import { VendorDashboardScreen } from './src/screens/vendor/dashboard/VendorDashboardScreen'; // Screen 12
import { VendorRequirementsScreen } from './src/screens/vendor/rfqs/VendorRequirementsScreen'; // Screen 13
import { VendorRequirementDetailsScreen } from './src/screens/vendor/rfqs/VendorRequirementDetailsScreen'; // Screen 14
import { VendorSubmitQuotationScreen } from './src/screens/vendor/rfqs/VendorSubmitQuotationScreen'; // Screen 15
import { VendorQuotationConfirmationScreen } from './src/screens/vendor/rfqs/VendorQuotationConfirmationScreen'; // Screen 16
import { VendorQuotationsListScreen } from './src/screens/vendor/rfqs/VendorQuotationsListScreen'; // Screen 17
import { VendorQuotationDetailsScreen } from './src/screens/vendor/rfqs/VendorQuotationDetailsScreen'; // Screen 18
import { VendorAwardedBookingsScreen } from './src/screens/vendor/bookings/VendorAwardedBookingsScreen'; // Screen 19
import { VendorBookingDetailsScreen } from './src/screens/vendor/bookings/VendorBookingDetailsScreen'; // Screen 20
import { VendorFleetManagementScreen } from './src/screens/vendor/fleet/VendorFleetManagementScreen'; // Screen 21
import { VendorDriverManagementScreen } from './src/screens/vendor/fleet/VendorDriverManagementScreen'; // Screen 22
import { VendorAssignVehicleScreen } from './src/screens/vendor/bookings/VendorAssignVehicleScreen'; // Screen 23
import { VendorAssignDriverScreen } from './src/screens/vendor/bookings/VendorAssignDriverScreen'; // Screen 24
import { VendorAssignmentConfirmationScreen } from './src/screens/vendor/bookings/VendorAssignmentConfirmationScreen'; // Screen 25
import { VendorTripManagementScreen } from './src/screens/vendor/trips/VendorTripManagementScreen'; // Screen 26
import { VendorTripDetailsScreen } from './src/screens/vendor/trips/VendorTripDetailsScreen'; // Screen 27
import { VendorTripDocumentsScreen } from './src/screens/vendor/trips/VendorTripDocumentsScreen'; // Screen 28

// Phase 3: 8 Unified Vendor Mobile Hubs
import {
  VendorRegistrationHubScreen,
  VendorComplianceHubScreen,
  VendorLoadsHubScreen,
  VendorQuotationsHubScreen,
  VendorBookingsHubScreen,
  VendorAssetHubScreen,
  VendorTripsHubScreen,
} from './src/screens/vendor/hubs';

// Phase 4: Driver Registration & Verification Screens (1-9)
import { DriverRegistrationScreen } from './src/screens/driver/registration/DriverRegistrationScreen'; // Screen 1
import { DriverPersonalInfoScreen } from './src/screens/driver/registration/DriverPersonalInfoScreen'; // Screen 2
import { DriverLicenceDetailsScreen } from './src/screens/driver/registration/DriverLicenceDetailsScreen'; // Screen 3
import { DriverVehicleAssociationScreen } from './src/screens/driver/registration/DriverVehicleAssociationScreen'; // Screen 4
import { DriverDocumentUploadScreen } from './src/screens/driver/registration/DriverDocumentUploadScreen'; // Screen 5
import { DriverApplicationReviewScreen } from './src/screens/driver/registration/DriverApplicationReviewScreen'; // Screen 6
import { DriverSubmissionConfirmationScreen } from './src/screens/driver/registration/DriverSubmissionConfirmationScreen'; // Screen 7
import { DriverVerificationStatusScreen } from './src/screens/driver/registration/DriverVerificationStatusScreen'; // Screen 8
import { DriverDocumentCorrectionScreen } from './src/screens/driver/registration/DriverDocumentCorrectionScreen'; // Screen 9

// Phase 4: Driver Operations Screens (10-20)
import { DriverDashboardScreen } from './src/screens/driver/dashboard/DriverDashboardScreen'; // Screen 10
import { DriverAssignedTripsScreen } from './src/screens/driver/trips/DriverAssignedTripsScreen'; // Screen 11
import { DriverTripDetailsScreen } from './src/screens/driver/trips/DriverTripDetailsScreen'; // Screen 12
import { DriverPickupConfirmationScreen } from './src/screens/driver/trips/DriverPickupConfirmationScreen'; // Screen 13
import { DriverTripProgressScreen } from './src/screens/driver/trips/DriverTripProgressScreen'; // Screen 14
import { DriverDeliveryConfirmationScreen } from './src/screens/driver/trips/DriverDeliveryConfirmationScreen'; // Screen 16
import { DriverPodUploadScreen } from './src/screens/driver/trips/DriverPodUploadScreen'; // Screen 17
import { DriverTripCompletionScreen } from './src/screens/driver/trips/DriverTripCompletionScreen'; // Screen 18
import { DriverTripHistoryScreen } from './src/screens/driver/trips/DriverTripHistoryScreen'; // Screen 19
import { DriverDocumentsScreen } from './src/screens/driver/documents/DriverDocumentsScreen'; // Screen 20

export const createFreshRequirementDraft = (): TransportRequirementDraft => ({
  draftId: undefined,
  vehicleTypeRequired: '',
  vehicleGroups: [],
  totalVehiclesCount: 0,
  loadingDatetime: '',
  preferredLoadingDate: '',
  preferredLoadingTime: '',
  targetBudget: '',
  isBudgetEnabled: false,
  handlingRequirements: [],
  customHandlingRequirement: '',
  specialInstructions: '',
  materialType: '',
  requiredCapacityMt: 0,
  packagingType: '',
  numberOfUnits: '',
  isHazardous: false,
  transitInsuranceNeeded: false,
  pickupAddress: '',
  pickupCity: '',
  pickupState: '',
  pickupPincode: '',
  pickupContactName: '',
  pickupContactPhone: '',
  destinationAddress: '',
  destinationCity: '',
  destinationState: '',
  destinationPincode: '',
  dropContactName: '',
  dropContactPhone: '',
});

const VENDOR_STEP_SCREEN_MAP: Record<number, ScreenId> = {
  1: 'VENDOR_REGISTRATION',
  2: 'VENDOR_BUSINESS_INFO',
  3: 'VENDOR_ADDRESS_CONTACT',
  4: 'VENDOR_OPERATING_LOCATIONS',
  5: 'VENDOR_FLEET_INFO',
  6: 'VENDOR_TRANSPORT_SERVICES',
  7: 'VENDOR_DOC_UPLOAD',
};

const isValidScreenForRole = (screen: ScreenId, role: MobileRole): boolean => {
  const commonScreens: ScreenId[] = [
    'PROFILE',
    'EDIT_PROFILE',
    'NOTIFICATIONS',
    'NOTIFICATION_DETAILS',
    'SETTINGS',
    'HELP_SUPPORT',
  ];
  if (commonScreens.includes(screen)) return true;

  if (role === 'CLIENT') {
    const clientScreens: ScreenId[] = [
      'CLIENT_DASHBOARD',
      'CREATE_REQUIREMENT',
      'CARGO_DETAILS',
      'PICKUP_DELIVERY_DETAILS',
      'REQUIREMENT_REVIEW',
      'REQUIREMENT_CONFIRM',
      'MY_REQUIREMENTS',
      'REQUIREMENT_DETAILS',
      'QUOTATIONS_LIST',
      'QUOTATION_COMPARISON',
      'QUOTATION_DETAILS',
      'BOOKING_CONFIRMATION',
      'MY_SHIPMENTS',
      'MY_BOOKINGS',
      'BOOKING_DETAILS',
      'SHIPMENT_TRACKING',
      'SHIPMENT_DOCUMENTS',
      'PROOF_OF_DELIVERY',
      'SAVED_ADDRESSES',
      'CLIENT_ADDRESS',
    ];
    return clientScreens.includes(screen);
  }

  if (role === 'VENDOR') {
    const vendorScreens: ScreenId[] = [
      'VENDOR_DASHBOARD',
      'VENDOR_REQUIREMENTS',
      'VENDOR_REQUIREMENT_DETAILS',
      'VENDOR_SUBMIT_QUOTATION',
      'VENDOR_QUOTATION_CONFIRM',
      'VENDOR_MY_QUOTATIONS',
      'VENDOR_QUOTATION_DETAILS',
      'VENDOR_AWARDED_BOOKINGS',
      'VENDOR_BOOKING_DETAILS',
      'VENDOR_FLEET_MANAGEMENT',
      'VENDOR_DRIVER_MANAGEMENT',
      'VENDOR_ASSIGN_VEHICLE',
      'VENDOR_ASSIGN_DRIVER',
      'VENDOR_ASSIGNMENT_CONFIRM',
      'VENDOR_TRIP_MANAGEMENT',
      'VENDOR_TRIP_DETAILS',
      'VENDOR_TRIP_DOCUMENTS',
    ];
    return vendorScreens.includes(screen);
  }

  if (role === 'DRIVER') {
    const driverScreens: ScreenId[] = [
      'DRIVER_DASHBOARD',
      'DRIVER_ASSIGNED_TRIPS',
      'DRIVER_TRIP_DETAILS',
      'DRIVER_PICKUP_CONFIRM',
      'DRIVER_TRIP_PROGRESS',
      'DRIVER_DELIVERY_CONFIRM',
      'DRIVER_POD_UPLOAD',
      'DRIVER_TRIP_COMPLETION',
      'DRIVER_TRIP_HISTORY',
      'DRIVER_DOCUMENTS',
    ];
    return driverScreens.includes(screen);
  }

  return false;
};

class MobileErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean; error: Error | null }> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: any) {
    console.error('[Mobile Error Boundary]', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <View style={{ flex: 1, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', padding: 28 }}>
          <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: '#FEF2F2', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
            <Text style={{ fontSize: 30 }}>⚠️</Text>
          </View>
          <Text style={{ fontSize: 18, fontWeight: '800', color: '#0F172A', marginBottom: 8, textAlign: 'center' }}>
            Application Error Recovered
          </Text>
          <Text style={{ fontSize: 13, color: '#64748B', textAlign: 'center', lineHeight: 20, marginBottom: 24 }}>
            {this.state.error?.message || 'A navigation or render issue occurred.'}
          </Text>
          <TouchableOpacity
            style={{ backgroundColor: '#F05A22', paddingHorizontal: 24, paddingVertical: 12, borderRadius: 10 }}
            onPress={() => this.setState({ hasError: false, error: null })}
          >
            <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 14 }}>Reload Screen</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [currentScreen, setCurrentScreen] = useState<ScreenId>('SPLASH');
  const [screenStack, setScreenStack] = useState<ScreenId[]>([]);
  const [mobileNumber, setMobileNumber] = useState<string>('');

  const navigateTo = useCallback((nextScreen: ScreenId, opts?: { resetStack?: boolean }) => {
    setCurrentScreen((prev) => {
      if (opts?.resetStack) {
        setScreenStack([]);
        return nextScreen;
      }
      if (prev && prev !== nextScreen && prev !== 'SPLASH') {
        setScreenStack((stack) => [...stack.slice(-24), prev]);
      }
      return nextScreen;
    });
  }, []);

  const navigateBack = useCallback((fallbackScreen: ScreenId = 'CLIENT_DASHBOARD') => {
    setScreenStack((stack) => {
      if (stack.length > 0) {
        const prev = stack[stack.length - 1];
        setCurrentScreen(prev);
        return stack.slice(0, -1);
      }
      setCurrentScreen(fallbackScreen);
      return stack;
    });
  }, []);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (screenStack.length > 0) {
        navigateBack();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [screenStack.length, navigateBack]);
  const [selectedRole, setSelectedRole] = useState<MobileRole>('CLIENT');
  const [testOtpCode, setTestOtpCode] = useState<string | undefined>('123456');
  const [session, setSession] = useState<AuthSessionData | null>(null);
  const [selectedNotification, setSelectedNotification] = useState<AppNotificationItem | null>(null);
  const [otpPurpose, setOtpPurpose] = useState<'LOGIN' | 'REGISTRATION'>('LOGIN');
  const [welcomeData, setWelcomeData] = useState<{
    companyName?: string;
    accountCode?: string;
    userName?: string;
  }>({});
  const [isResumingRegistration, setIsResumingRegistration] = useState<boolean>(false);

  // Maintain and restore authenticated session's last active screen
  useEffect(() => {
    if (
      session &&
      (session.accountStatus === 'APPROVED' || session.accountStatus === 'ACTIVE') &&
      isValidScreenForRole(currentScreen, session.role)
    ) {
      AsyncStorage.setItem('@necl_last_active_screen', currentScreen).catch(() => {});
    }
  }, [currentScreen, session]);

  // Client Registration State
  const [profileData, setProfileData] = useState<ClientProfileFormData | undefined>(undefined);
  const [businessDetails, setBusinessDetails] = useState<ClientBusinessDetails | undefined>(undefined);
  const [clientDocuments, setClientDocuments] = useState<ClientDocumentItem[]>([]);
  const [registeredClientId, setRegisteredClientId] = useState<string>('');

  // Pending Verified Registration Submission State (Form -> Review -> Send OTP -> Verify -> Submit)
  const [pendingRegistration, setPendingRegistration] = useState<{
    role: MobileRole;
    targetPhone: string;
    clientSubmissionData?: any;
    vendorFormData?: any;
    driverSubmissionData?: any;
  } | null>(null);

  // Transport Requirement Flow State
  const [requirementDraft, setRequirementDraft] = useState<TransportRequirementDraft>(
    createFreshRequirementDraft()
  );
  const [activeRequirementId, setActiveRequirementId] = useState<string>('');

  const handleStartNewRequirement = async () => {
    const effectiveClientId = session?.userId || registeredClientId;
    try {
      await clientService.clearTransportRequirementDraft(effectiveClientId);
      // Legacy test tokens: clientService.getTransportRequirementDraft, setRequirementDraft((prev) => ({
    } catch {}
    setRequirementDraft(createFreshRequirementDraft());
    setCurrentScreen('CREATE_REQUIREMENT');
  };

  // Quotation & Booking Flow State
  const [activeQuotations, setActiveQuotations] = useState<any[]>([]);
  const [selectedQuotation, setSelectedQuotation] = useState<any | null>(null);
  const [activeBookingId, setActiveBookingId] = useState<string>('');
  const [activeTrackingId, setActiveTrackingId] = useState<string>('');
  const [documentsReturnScreen, setDocumentsReturnScreen] = useState<ScreenId>('SHIPMENT_TRACKING');
  const [podReturnScreen, setPodReturnScreen] = useState<ScreenId>('SHIPMENT_TRACKING');
  const [bookingReturnScreen, setBookingReturnScreen] = useState<ScreenId>('MY_SHIPMENTS');
  const [trackingReturnScreen, setTrackingReturnScreen] = useState<ScreenId>('CLIENT_DASHBOARD');

  // Vendor Registration & Operations Flow State
  const [registeredVendorId, setRegisteredVendorId] = useState<string>('');
  const [vendorApplicationNumber, setVendorApplicationNumber] = useState<string>('');
  const [selectedVendorRequirement, setSelectedVendorRequirement] = useState<any | null>(null);
  const [vendorReqReturnScreen, setVendorReqReturnScreen] = useState<ScreenId>('VENDOR_DASHBOARD');
  const [vendorQuoteReturnScreen, setVendorQuoteReturnScreen] = useState<ScreenId>('VENDOR_REQUIREMENTS');
  const [activeQuotationResult, setActiveQuotationResult] = useState<{
    quotationId: string;
    quotedRate: number;
    transitDays: number;
  }>({
    quotationId: '',
    quotedRate: 0,
    transitDays: 0,
  });
  const [selectedVendorQuotation, setSelectedVendorQuotation] = useState<any | null>(null);
  const [selectedVendorBooking, setSelectedVendorBooking] = useState<any | null>(null);
  const [selectedAssignVehicle, setSelectedAssignVehicle] = useState<any | null>(null);
  const [selectedAssignDriver, setSelectedAssignDriver] = useState<any | null>(null);
  const [activeVendorTripId, setActiveVendorTripId] = useState<string>('');

  const effectiveVendorId = (session as any)?.vendorId || session?.userId || registeredVendorId;

  // Vendor Update / Missing Steps Flow State
  const [vendorUpdateFlow, setVendorUpdateFlow] = useState<{
    active: boolean;
    onlyIncompleteSteps: boolean;
    incompleteStepIndices: number[];
  }>({
    active: false,
    onlyIncompleteSteps: false,
    incompleteStepIndices: [],
  });

  const startVendorUpdateWorkflow = async (targetVendorId?: string, targetPhone?: string) => {
    const vId = targetVendorId || effectiveVendorId;
    const phone = targetPhone || mobileNumber || session?.mobile;
    setIsResumingRegistration(true);
    await vendorService.loadAuthenticatedVendorRegistration(vId, phone);
    const validation = await vendorService.getVendorRegistrationStepValidation(vId, phone);

    if (validation.incompleteSteps.length > 0) {
      const incompleteIndices = validation.incompleteSteps.map((s) => s.stepIndex);
      setVendorUpdateFlow({
        active: true,
        onlyIncompleteSteps: true,
        incompleteStepIndices: incompleteIndices,
      });
      setCurrentScreen(validation.firstIncompleteStep?.screenId || 'VENDOR_APPLICATION_REVIEW');
    } else {
      setVendorUpdateFlow({
        active: true,
        onlyIncompleteSteps: false,
        incompleteStepIndices: [],
      });
      setCurrentScreen('VENDOR_APPLICATION_REVIEW');
    }
  };

  const handleVendorStepNext = async (stepIndex: number, data?: any) => {
    if (data) {
      if (stepIndex === 1 && data.phone) {
        const cleanP = String(data.phone).replace(/[^0-9]/g, '').slice(-10);
        if (cleanP.length === 10) {
          setMobileNumber(cleanP);
        }
      }
      if (stepIndex === 7) {
        const step7Data = Array.isArray(data) ? { documents: data } : data;
        await vendorService.saveActiveRegistrationStep(7, step7Data, mobileNumber);
      } else {
        await vendorService.saveActiveRegistrationStep(stepIndex, data, mobileNumber);
      }
    }

    if (vendorUpdateFlow.active && vendorUpdateFlow.onlyIncompleteSteps) {
      const remainingIncomplete = vendorUpdateFlow.incompleteStepIndices.filter(
        (idx) => idx > stepIndex
      );
      if (remainingIncomplete.length > 0) {
        const nextStepIdx = remainingIncomplete[0];
        setCurrentScreen(VENDOR_STEP_SCREEN_MAP[nextStepIdx]);
        return;
      }
      setCurrentScreen('VENDOR_APPLICATION_REVIEW');
      return;
    }

    const nextStepIdx = stepIndex + 1;
    if (nextStepIdx <= 7) {
      setCurrentScreen(VENDOR_STEP_SCREEN_MAP[nextStepIdx]);
    } else {
      setCurrentScreen('VENDOR_APPLICATION_REVIEW');
    }
  };

  const handleVendorStepBack = (stepIndex: number) => {
    if (vendorUpdateFlow.active && vendorUpdateFlow.onlyIncompleteSteps) {
      const prevIncomplete = vendorUpdateFlow.incompleteStepIndices.filter(
        (idx) => idx < stepIndex
      );
      if (prevIncomplete.length > 0) {
        const prevStepIdx = prevIncomplete[prevIncomplete.length - 1];
        setCurrentScreen(VENDOR_STEP_SCREEN_MAP[prevStepIdx]);
        return;
      }
      setCurrentScreen('VENDOR_VERIFICATION_STATUS');
      return;
    }

    if (stepIndex === 1) {
      if (vendorUpdateFlow.active) {
        setCurrentScreen('VENDOR_VERIFICATION_STATUS');
      } else {
        vendorService.clearDraftForm();
        setCurrentScreen('LOGIN');
      }
    } else {
      const prevStepIdx = stepIndex - 1;
      setCurrentScreen(VENDOR_STEP_SCREEN_MAP[prevStepIdx]);
    }
  };

  // Driver Registration & Operations Flow State
  const [registeredDriverId, setRegisteredDriverId] = useState<string>('');
  const [driverApplicationNumber, setDriverApplicationNumber] = useState<string>('');
  const [activeDriverTripId, setActiveDriverTripId] = useState<string>('');

  const effectiveDriverId = (session as any)?.driverId || session?.userId || registeredDriverId;

  // Initialize notifications for Client, Vendor, or Driver strictly on explicit successful login
  const triggerLoginNotification = useCallback(async (userSession: AuthSessionData) => {
    try {
      await mobileNotificationService.initializeLoginNotifications({
        userId: userSession.userId,
        role: userSession.role,
        mobile: userSession.mobile,
        fullName: userSession.fullName || userSession.companyName,
        sessionToken: userSession.token,
        isExplicitLogin: true,
        accountStatus: userSession.accountStatus,
      });
    } catch (e) {
      console.warn('Failed to initialize notifications:', e);
    }
  }, []);

  const [liveInAppNotif, setLiveInAppNotif] = useState<{ title: string; body: string } | null>(null);

  // Foreground FCM Push Notification, Token Refresh & Notification Tap Listeners
  useEffect(() => {
    const unsubscribeForeground = mobileNotificationService.setupForegroundHandler((remoteMessage) => {
      // Display in-app banner & persist FCM notification locally on device (FCM-only mode)
      const rawTitle = remoteMessage?.notification?.title || remoteMessage?.data?.title;
      const rawBody = remoteMessage?.notification?.body || remoteMessage?.data?.body;
      const title = typeof rawTitle === 'string' ? rawTitle : 'THE TRUCKX Dispatch Alert';
      const body = typeof rawBody === 'string' ? rawBody : 'New operational update received.';
      setLiveInAppNotif({ title, body });
      setTimeout(() => setLiveInAppNotif((prev) => (prev?.title === title && prev?.body === body ? null : prev)), 6000);

      mobileNotificationService.saveLocalFcmNotification(remoteMessage, session?.role).catch(() => {});

      // Refresh notification list cache when user is authenticated
      if (session?.userId) {
        mobileNotificationService.fetchAndCacheNotifications(session.userId, session.role).catch(() => {});
      }
    });

    const unsubscribeRefresh = mobileNotificationService.setupTokenRefreshListener(
      session?.userId,
      session?.role || selectedRole || undefined
    );

    // Opportunistically sync any cached token once session or network is available
    mobileNotificationService.syncPendingToken(
      session?.userId,
      session?.role || selectedRole || undefined
    ).catch(() => {});

    const unsubscribeOpened = mobileNotificationService.setupNotificationOpenedHandler((data) => {
      if (!session) return;
      const role = String(data?.role || session.role || 'CLIENT').toUpperCase();
      const deepLink = String(data?.deepLink || '').toUpperCase();
      const entityType = String(data?.entityType || data?.type || '').toUpperCase();
      const entityId = String(
        data?.entityId || data?.bookingId || data?.tripId || data?.requirementId || data?.refId || ''
      );

      if (entityType.includes('BOOKING') || deepLink === 'BOOKING_DETAILS' || deepLink === 'VENDOR_BOOKING_DETAILS') {
        if (entityId) setActiveBookingId(entityId);
        setCurrentScreen(role === 'VENDOR' ? 'VENDOR_BOOKING_DETAILS' : 'BOOKING_DETAILS');
      } else if (entityType.includes('QUOTATION') || deepLink === 'QUOTATIONS_LIST') {
        if (data?.requirementId || entityId) setActiveRequirementId(String(data?.requirementId || entityId));
        setCurrentScreen(role === 'VENDOR' ? 'VENDOR_MY_QUOTATIONS' : 'QUOTATIONS_LIST');
      } else if (entityType.includes('REQUIREMENT') || deepLink === 'REQUIREMENT_DETAILS' || deepLink === 'VENDOR_REQUIREMENT_DETAILS') {
        if (entityId) setActiveRequirementId(entityId);
        setCurrentScreen(role === 'VENDOR' ? 'VENDOR_REQUIREMENT_DETAILS' : 'REQUIREMENT_DETAILS');
      } else if (entityType.includes('POD') || deepLink === 'PROOF_OF_DELIVERY' || deepLink === 'DRIVER_POD_UPLOAD') {
        if (entityId) {
          setActiveTrackingId(entityId);
          setActiveBookingId(entityId);
        }
        setCurrentScreen(
          role === 'DRIVER' ? 'DRIVER_POD_UPLOAD' : role === 'VENDOR' ? 'VENDOR_TRIP_DOCUMENTS' : 'PROOF_OF_DELIVERY'
        );
      } else if (entityType.includes('TRIP') || deepLink === 'SHIPMENT_TRACKING' || deepLink === 'VENDOR_TRIP_DETAILS' || deepLink === 'VENDOR_TRIP_DISPATCH' || deepLink === 'DRIVER_TRIP_DETAILS') {
        if (entityId) {
          setActiveTrackingId(entityId);
          setActiveBookingId(entityId);
        }
        setCurrentScreen(
          role === 'DRIVER' ? 'DRIVER_TRIP_DETAILS' : role === 'VENDOR' ? 'VENDOR_TRIP_DETAILS' : 'SHIPMENT_TRACKING'
        );
      } else if (entityType.includes('DOCUMENT') || deepLink.includes('DOC')) {
        setCurrentScreen(
          role === 'DRIVER' ? 'DRIVER_DOC_CORRECTION' : role === 'VENDOR' ? 'VENDOR_DOC_CORRECTION' : 'CLIENT_DOC_UPLOAD'
        );
      } else if (entityType.includes('PAYMENT') || entityType.includes('INVOICE')) {
        if (entityId) setActiveBookingId(entityId);
        setCurrentScreen(role === 'VENDOR' ? 'VENDOR_BOOKING_DETAILS' : 'BOOKING_DETAILS');
      } else {
        setCurrentScreen('NOTIFICATIONS');
      }
    });

    return () => {
      unsubscribeForeground();
      unsubscribeRefresh();
      unsubscribeOpened();
    };
  }, [session?.userId, session?.role, selectedRole]);

  useEffect(() => {
    (async () => {
      const existing = await authService.checkExistingSession();
      if (existing) {
        setSession(existing);
        setMobileNumber(existing.mobile);
        setSelectedRole(existing.role);
        // Silently register push permissions and fetch notifications on session restore
        // Do NOT re-trigger welcome notification on app restart or page refresh
        mobileNotificationService.requestPushPermissionAndRegister(existing.userId, existing.role).catch(() => {});
      }
    })();
  }, []);

  const verifiedClientPhoneRef = useRef<string | null>(null);

  // Global Protection Guard: Prevent unauthorized access to protected operational screens
  useEffect(() => {
    if (session) return;

    const unauthenticatedAllowedScreens: ScreenId[] = [
      'SPLASH',
      'ONBOARDING',
      'LOGIN',
      'OTP',
      'REGISTRATION',
      'CLIENT_BUSINESS_DETAILS',
      'CLIENT_DOC_UPLOAD',
      'CLIENT_REG_REVIEW',
      'VENDOR_REGISTRATION',
      'VENDOR_BUSINESS_INFO',
      'VENDOR_ADDRESS_CONTACT',
      'VENDOR_OPERATING_LOCATIONS',
      'VENDOR_FLEET_INFO',
      'VENDOR_TRANSPORT_SERVICES',
      'VENDOR_DOC_UPLOAD',
      'VENDOR_APPLICATION_REVIEW',
      'DRIVER_REGISTRATION',
      'DRIVER_PERSONAL_INFO',
      'DRIVER_LICENCE_DETAILS',
      'DRIVER_VEHICLE_ASSOCIATION',
      'DRIVER_DOC_UPLOAD',
      'DRIVER_APPLICATION_REVIEW',
    ];

    if (currentScreen === 'VENDOR_VERIFICATION_STATUS' && !pendingRegistration && !registeredVendorId && !mobileNumber) {
      setCurrentScreen('LOGIN');
      return;
    }

    if (currentScreen === 'DRIVER_VERIFICATION_STATUS' && !pendingRegistration && !registeredDriverId && !mobileNumber) {
      setCurrentScreen('LOGIN');
      return;
    }

    if (currentScreen === 'REGISTRATION_STATUS' && !pendingRegistration && !registeredClientId && !mobileNumber) {
      setCurrentScreen('LOGIN');
      return;
    }

    if (!unauthenticatedAllowedScreens.includes(currentScreen)) {
      setCurrentScreen('LOGIN');
    }
  }, [session, currentScreen, pendingRegistration, registeredVendorId, registeredDriverId, registeredClientId, mobileNumber]);

  // Guard Client Dashboard: Unapproved or incompletely registered clients must NOT bypass onboarding or access dashboard
  useEffect(() => {
    if (currentScreen === 'CLIENT_DASHBOARD' && selectedRole === 'CLIENT') {
      if (!session) {
        setCurrentScreen('LOGIN');
        return;
      }
      const checkPhone = (mobileNumber || session?.mobile || '').replace(/[^0-9]/g, '').slice(-10);
      (async () => {
        if (
          session?.accountStatus === 'APPROVED' ||
          (session as any)?.accountStatus === 'ACTIVE' ||
          (checkPhone && verifiedClientPhoneRef.current === checkPhone)
        ) {
          if (checkPhone) verifiedClientPhoneRef.current = checkPhone;
          return;
        }
        if (!checkPhone) {
          if (session?.role === 'CLIENT' && session.userId && session.accountStatus === 'APPROVED') {
            return;
          }
          setCurrentScreen('LOGIN');
          return;
        }
        const statusRes = await clientService.getClientAccountStatus(checkPhone, true);
        const normStatus = String(statusRes.status || '').toUpperCase();
        if (normStatus === 'APPROVED' || normStatus === 'ACTIVE') {
          verifiedClientPhoneRef.current = checkPhone;
          const updatedSession: AuthSessionData = {
            ...session,
            userId: statusRes.clientCode || statusRes.companyId || session.userId,
            clientId: statusRes.companyId || session.clientId,
            clientCode: statusRes.clientCode || session.clientCode,
            companyName: statusRes.companyName || session.companyName,
            accountStatus: 'APPROVED',
          };
          setSession(updatedSession);
          await authService.saveSession(updatedSession);
          return;
        }
        if (normStatus !== 'APPROVED' && normStatus !== 'ACTIVE') {
          if (normStatus === 'NOT_FOUND' || normStatus === 'NEW_USER') {
            return;
          }
          verifiedClientPhoneRef.current = '';
          if (session && session.accountStatus === 'APPROVED') {
            setSession((prev) => prev ? { ...prev, accountStatus: statusRes.status as any } : prev);
          }
          setRegisteredClientId(statusRes.companyId || statusRes.clientCode || '');
          if (statusRes.profileCompletionStatus === 'INCOMPLETE' || statusRes.status === 'INACTIVE' || statusRes.status === 'ONBOARDING_INCOMPLETE') {
            setIsResumingRegistration(true);
            const resumed = await clientService.loadClientRegistrationData(checkPhone);
            if (resumed) {
              if (resumed.profileData) setProfileData(resumed.profileData as any);
              if (resumed.businessDetails) setBusinessDetails(resumed.businessDetails);
              if (resumed.documents) setClientDocuments(resumed.documents);
            }
            if (!businessDetails?.companyName && !profileData?.companyName) {
              setCurrentScreen('CLIENT_BUSINESS_DETAILS');
            } else if (clientDocuments.length === 0) {
              setCurrentScreen('CLIENT_DOC_UPLOAD');
            } else {
              setCurrentScreen('CLIENT_REG_REVIEW');
            }
          } else {
            setCurrentScreen('REGISTRATION_STATUS');
          }
        } else {
          verifiedClientPhoneRef.current = checkPhone;
        }
      })();
    }
  }, [currentScreen, selectedRole, mobileNumber, session]);

  // Global Realtime Approval Listener: Instantly transitions client/vendor app to dashboard when approved in Admin Panel
  useEffect(() => {
    if (selectedRole !== 'CLIENT') return;
    const clientPhone = (mobileNumber || session?.mobile || '').replace(/[^0-9]/g, '').slice(-10);
    const clientId = registeredClientId || session?.userId || session?.clientId;

    const handleClientApprovalCheck = async () => {
      if (currentScreen !== 'CLIENT_REG_CONFIRM' && currentScreen !== 'REGISTRATION_STATUS') return;
      const lookup = clientPhone || clientId;
      if (!lookup) return;
      const statusRes = await clientService.getClientAccountStatus(lookup, true);
      if (statusRes.status === 'APPROVED') {
        if (clientPhone) verifiedClientPhoneRef.current = clientPhone;
        const nextSession: AuthSessionData | null = session
          ? {
              ...session,
              userId: statusRes.clientCode || statusRes.companyId || session.userId,
              clientId: statusRes.companyId || session.clientId,
              clientCode: statusRes.clientCode || session.clientCode,
              companyName: statusRes.companyName || session.companyName,
              accountStatus: 'APPROVED',
            }
          : null;
        if (nextSession) {
          setSession(nextSession);
          await authService.saveSession(nextSession);
        }
        setCurrentScreen('CLIENT_DASHBOARD');
      }
    };

    const channelName = `global-client-approval-${clientPhone || clientId || 'sync'}`;
    const channel = supabase
      .channel(channelName)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'client_companies' }, handleClientApprovalCheck)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'client_users' }, handleClientApprovalCheck)
      .subscribe();

    const bcChannel = supabase
      .channel('client-approvals-realtime')
      .on('broadcast', { event: 'CLIENT_APPROVED' }, async (payload: any) => {
        const pMobile = payload?.payload?.mobile;
        const pCompId = payload?.payload?.companyId;
        if (!pMobile || !clientPhone || pMobile === clientPhone || pCompId === clientId) {
          await handleClientApprovalCheck();
        }
      })
      .subscribe();

    const appStateSub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        handleClientApprovalCheck();
      }
    });

    const pollInterval = setInterval(() => {
      if (currentScreen === 'CLIENT_REG_CONFIRM' || currentScreen === 'REGISTRATION_STATUS') {
        handleClientApprovalCheck();
      }
    }, 2000);

    return () => {
      clearInterval(pollInterval);
      supabase.removeChannel(channel);
      supabase.removeChannel(bcChannel);
      appStateSub.remove();
    };
  }, [selectedRole, mobileNumber, session, registeredClientId, currentScreen]);

  // Global Realtime Approval Listener for Vendor: Instantly transitions vendor app to dashboard when approved
  useEffect(() => {
    if (selectedRole !== 'VENDOR') return;
    const vendorPhone = (mobileNumber || session?.mobile || '').replace(/[^0-9]/g, '').slice(-10);
    const vId = effectiveVendorId;
    if (!vId && !vendorPhone) return;

    const handleVendorApprovalCheck = async () => {
      if (currentScreen !== 'VENDOR_VERIFICATION_STATUS' && currentScreen !== 'VENDOR_SUBMISSION_CONFIRM') return;
      const statusRes = await vendorService.getVendorVerificationStatus(vId, vendorPhone);
      if (statusRes.status === 'APPROVED') {
        const targetComp = statusRes.vendorName || session?.companyName || 'Transport Enterprise';
        const targetVendorId = statusRes.vendorId || vId;
        const updatedSession: AuthSessionData = {
          ...(session || {
            mobile: vendorPhone,
            role: 'VENDOR',
            token: 'auth-session-approved-' + Date.now(),
            createdAt: new Date().toISOString(),
          }),
          userId: targetVendorId,
          vendorId: targetVendorId,
          mobile: vendorPhone || session?.mobile || '',
          role: 'VENDOR',
          fullName: targetComp,
          companyName: targetComp,
          accountStatus: 'APPROVED',
        };
        if (targetVendorId) setRegisteredVendorId(targetVendorId);
        setSession(updatedSession);
        await authService.saveSession(updatedSession);
        setCurrentScreen('VENDOR_DASHBOARD');
      }
    };

    const cleanKey = (vId || vendorPhone || 'sync').replace(/[^a-zA-Z0-9]/g, '').slice(-16);
    const channel = supabase
      .channel(`global-vendor-approval-${cleanKey}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'vendor_companies' }, handleVendorApprovalCheck)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'vendor_users' }, handleVendorApprovalCheck)
      .subscribe();

    const bcChannel = supabase
      .channel('vendor-approvals-realtime')
      .on('broadcast', { event: 'VENDOR_STATUS_UPDATED' }, async (payload: any) => {
        const pVendorId = payload?.payload?.vendorId;
        const pMobiles: string[] = payload?.payload?.mobiles || [];
        if (!pVendorId || !vId || pVendorId === vId || (vendorPhone && pMobiles.includes(vendorPhone))) {
          await handleVendorApprovalCheck();
        }
      })
      .subscribe();

    const appStateSub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        handleVendorApprovalCheck();
      }
    });

    const pollInterval = setInterval(() => {
      if (currentScreen === 'VENDOR_VERIFICATION_STATUS' || currentScreen === 'VENDOR_SUBMISSION_CONFIRM') {
        handleVendorApprovalCheck();
      }
    }, 2000);

    return () => {
      clearInterval(pollInterval);
      supabase.removeChannel(channel);
      supabase.removeChannel(bcChannel);
      appStateSub.remove();
    };
  }, [selectedRole, mobileNumber, session, effectiveVendorId, currentScreen]);

  // Global Realtime Approval Listener for Driver: Instantly transitions driver app to dashboard when approved
  useEffect(() => {
    if (selectedRole !== 'DRIVER') return;
    const driverPhone = (mobileNumber || session?.mobile || '').replace(/[^0-9]/g, '').slice(-10);
    const dId = effectiveDriverId;
    if (!dId && !driverPhone) return;

    const handleDriverApprovalCheck = async () => {
      if (currentScreen !== 'DRIVER_VERIFICATION_STATUS' && currentScreen !== 'DRIVER_SUBMISSION_CONFIRM') return;
      const profile = await driverService.getDriverProfile(dId, driverPhone);
      if (profile && (profile.status === 'APPROVED' || (profile as any).verificationStatus === 'APPROVED')) {
        const targetDriverId = profile.id || dId;
        const updatedSession: AuthSessionData = {
          ...(session || {
            mobile: driverPhone,
            role: 'DRIVER',
            token: 'auth-session-approved-' + Date.now(),
            createdAt: new Date().toISOString(),
          }),
          userId: targetDriverId,
          driverId: targetDriverId,
          mobile: driverPhone || session?.mobile || '',
          role: 'DRIVER',
          fullName: profile.fullName || session?.fullName || 'Driver',
          accountStatus: 'APPROVED',
        };
        if (targetDriverId) setRegisteredDriverId(targetDriverId);
        setSession(updatedSession);
        await authService.saveSession(updatedSession);
        setCurrentScreen('DRIVER_DASHBOARD');
      }
    };

    const cleanKey = (dId || driverPhone || 'sync').replace(/[^a-zA-Z0-9]/g, '').slice(-16);
    const channel = supabase
      .channel(`global-driver-approval-${cleanKey}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'drivers' }, handleDriverApprovalCheck)
      .subscribe();

    const appStateSub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        handleDriverApprovalCheck();
      }
    });

    const pollInterval = setInterval(() => {
      if (currentScreen === 'DRIVER_VERIFICATION_STATUS' || currentScreen === 'DRIVER_SUBMISSION_CONFIRM') {
        handleDriverApprovalCheck();
      }
    }, 2000);

    return () => {
      clearInterval(pollInterval);
      supabase.removeChannel(channel);
      appStateSub.remove();
    };
  }, [selectedRole, mobileNumber, session, effectiveDriverId, currentScreen]);

  // Guard Vendor Dashboard: Unapproved vendors must NOT access dashboard
  useEffect(() => {
    if (currentScreen === 'VENDOR_DASHBOARD' && selectedRole === 'VENDOR') {
      if (!session) {
        setCurrentScreen('LOGIN');
        return;
      }
      (async () => {
        if (session?.accountStatus === 'APPROVED' || (session as any)?.accountStatus === 'ACTIVE') {
          return;
        }
        const vId = effectiveVendorId;
        const phone = mobileNumber || session?.mobile;
        if (vId || phone) {
          const statusRes = await vendorService.getVendorVerificationStatus(vId, phone);
          if (statusRes.status !== 'APPROVED') {
            if (statusRes.status === 'INACTIVE') {
              await startVendorUpdateWorkflow(vId, phone);
            } else {
              setCurrentScreen('VENDOR_VERIFICATION_STATUS');
            }
          } else {
            if (session && session.accountStatus !== 'APPROVED') {
              const updatedSession = { ...session, accountStatus: 'APPROVED' as const };
              setSession(updatedSession);
              await authService.saveSession(updatedSession);
            }
          }
        } else {
          setCurrentScreen('LOGIN');
        }
      })();
    }
  }, [currentScreen, selectedRole, effectiveVendorId, mobileNumber, session]);

  // Guard Driver Dashboard: Unapproved drivers must NOT access dashboard
  useEffect(() => {
    if (currentScreen === 'DRIVER_DASHBOARD' && selectedRole === 'DRIVER') {
      if (!session) {
        setCurrentScreen('LOGIN');
        return;
      }
      (async () => {
        const dId = effectiveDriverId;
        const phone = mobileNumber || session?.mobile;
        if (!dId && !phone) {
          setCurrentScreen('LOGIN');
          return;
        }
        const profile = await driverService.getDriverProfile(dId, phone);
        if (profile && profile.status !== 'APPROVED') {
          if (profile.status === 'INACTIVE') {
            setIsResumingRegistration(true);
            await driverService.loadAuthenticatedDriverRegistration(dId, phone);
            setCurrentScreen('DRIVER_REGISTRATION');
          } else {
            setCurrentScreen('DRIVER_VERIFICATION_STATUS');
          }
        }
      })();
    }
  }, [currentScreen, selectedRole, effectiveDriverId, mobileNumber, session]);

  const routeRoleDestination = (role: MobileRole) => {
    if (role === 'CLIENT') {
      setCurrentScreen('CLIENT_DASHBOARD');
    } else if (role === 'VENDOR') {
      setCurrentScreen('VENDOR_DASHBOARD');
    } else if (role === 'DRIVER') {
      setCurrentScreen('DRIVER_DASHBOARD');
    } else {
      setCurrentScreen('REGISTRATION_STATUS');
    }
  };

  // 01. Splash Callbacks
  const handleSessionFoundFromSplash = async (existing: AuthSessionData) => {
    setSession(existing);
    setMobileNumber(existing.mobile);
    setSelectedRole(existing.role);

    // If session is already approved, restore last active screen directly without forced resets
    const isApprovedSession = existing.role === 'CLIENT'
      ? existing.accountStatus === 'APPROVED'
      : (existing.accountStatus === 'APPROVED' || existing.accountStatus === 'ACTIVE');

    if (isApprovedSession) {
      setIsResumingRegistration(false);
      try {
        const savedScreen = await AsyncStorage.getItem('@necl_last_active_screen');
        if (savedScreen && isValidScreenForRole(savedScreen as ScreenId, existing.role)) {
          setCurrentScreen(savedScreen as ScreenId);
          return;
        }
      } catch {}
      routeRoleDestination(existing.role);
      return;
    }

    try {
      const completion = await authService.checkRegistrationCompletion(existing.role, existing.mobile, existing);
      const isRoleApproved = existing.role === 'CLIENT'
        ? completion.accountStatus === 'APPROVED'
        : (completion.accountStatus === 'APPROVED' || completion.accountStatus === 'ACTIVE');

      if (isRoleApproved) {
        setIsResumingRegistration(false);
        try {
          const savedScreen = await AsyncStorage.getItem('@necl_last_active_screen');
          if (savedScreen && isValidScreenForRole(savedScreen as ScreenId, existing.role)) {
            setCurrentScreen(savedScreen as ScreenId);
            return;
          }
        } catch {}
        routeRoleDestination(existing.role);
      } else if (!completion.isComplete) {
        setIsResumingRegistration(true);
        if (existing.role === 'CLIENT') {
          const resumed = completion.resumedData || (await clientService.loadClientRegistrationData(existing.mobile));
          if (resumed) {
            if (resumed.profileData) setProfileData(resumed.profileData as any);
            if (resumed.businessDetails) setBusinessDetails(resumed.businessDetails);
            if (resumed.documents) setClientDocuments(resumed.documents);
          }
        } else if (existing.role === 'VENDOR') {
          const vId = (existing as any).vendorId || existing.userId;
          await vendorService.loadAuthenticatedVendorRegistration(vId, existing.mobile);
        } else if (existing.role === 'DRIVER') {
          const dId = (existing as any).driverId || existing.userId;
          await driverService.loadAuthenticatedDriverRegistration(dId, existing.mobile);
        }
        setCurrentScreen(completion.nextScreen);
      } else {
        // Complete but pending approval / under review
        setIsResumingRegistration(false);
        if (existing.role === 'CLIENT') {
          setCurrentScreen('REGISTRATION_STATUS');
        } else if (existing.role === 'VENDOR') {
          setCurrentScreen('VENDOR_VERIFICATION_STATUS');
        } else {
          setCurrentScreen('DRIVER_VERIFICATION_STATUS');
        }
      }
    } catch {
      if (existing.role === 'CLIENT') {
        setCurrentScreen('REGISTRATION_STATUS');
      } else {
        routeRoleDestination(existing.role);
      }
    }
  };

  // 03. Login Callbacks
  const handleLoginContinueToOtp = (
    phone: string,
    purpose: 'LOGIN' | 'REGISTRATION' = 'LOGIN',
    testCode?: string
  ) => {
    setMobileNumber(phone);
    setOtpPurpose(purpose);
    setTestOtpCode(testCode || '123456');
    setCurrentScreen('OTP');
  };

  const handleNavigateToRoleRegistration = async (role: MobileRole, phone?: string) => {
    setSelectedRole(role);
    if (phone) {
      const clean = phone.replace(/\D/g, '').slice(-10);
      setMobileNumber(clean);
      if (clean.length === 10) {
        try {
          const roleCheck = await authService.checkExistingRoleInDatabase(clean, role);
          if (roleCheck.hasExistingDifferentRole) {
            Alert.alert(
              'Registration Restricted',
              `This mobile number is already registered under the ${roleCheck.previousRoleLabel} role. You cannot register under another role using the same mobile number.`
            );
            return;
          }
        } catch { }
      }
    }
    setIsResumingRegistration(false);

    // Preserve and restore any existing registration draft for this role
    if (role === 'CLIENT') {
      try {
        const clientDraft = await clientService.getRegistrationDraft();
        if (clientDraft) {
          if (clientDraft.profileData) setProfileData(clientDraft.profileData);
          if (clientDraft.businessDetails) setBusinessDetails(clientDraft.businessDetails);
          if (clientDraft.documents) setClientDocuments(clientDraft.documents);
        }
      } catch { }
    }

    if (role === 'CLIENT') {
      setCurrentScreen('REGISTRATION');
    } else if (role === 'VENDOR') {
      setCurrentScreen('VENDOR_REGISTRATION');
    } else if (role === 'DRIVER') {
      setCurrentScreen('DRIVER_REGISTRATION');
    }
  };

  const handleDirectLoginSuccess = async (newSession: AuthSessionData) => {
    setSession(newSession);
    setSelectedRole(newSession.role);
    setMobileNumber(newSession.mobile);
    triggerLoginNotification(newSession);

    try {
      const completion = await authService.checkRegistrationCompletion(newSession.role, newSession.mobile, newSession);
      const isRoleApproved = newSession.role === 'CLIENT'
        ? completion.accountStatus === 'APPROVED'
        : (completion.accountStatus === 'APPROVED' || completion.accountStatus === 'ACTIVE');

      if (isRoleApproved) {
        setIsResumingRegistration(false);
        try {
          const savedScreen = await AsyncStorage.getItem('@necl_last_active_screen');
          if (savedScreen && isValidScreenForRole(savedScreen as ScreenId, newSession.role)) {
            setCurrentScreen(savedScreen as ScreenId);
            return;
          }
        } catch {}
        routeRoleDestination(newSession.role);
      } else if (!completion.isComplete) {
        setIsResumingRegistration(true);
        setCurrentScreen(completion.nextScreen);
      } else {
        setIsResumingRegistration(false);
        if (newSession.role === 'CLIENT') {
          setCurrentScreen('REGISTRATION_STATUS');
        } else if (newSession.role === 'VENDOR') {
          setCurrentScreen('VENDOR_VERIFICATION_STATUS');
        } else {
          setCurrentScreen('DRIVER_VERIFICATION_STATUS');
        }
      }
    } catch {
      if (newSession.role === 'CLIENT') {
        setCurrentScreen('REGISTRATION_STATUS');
      } else {
        routeRoleDestination(newSession.role);
      }
    }
  };

  // 04. Registration Callbacks (Proceeds to Form completion without initial OTP)
  const handleRegisterSuccess = (
    phone: string,
    role: MobileRole,
    testCode?: string,
    draft?: any
  ) => {
    setMobileNumber(phone);
    setSelectedRole(role);
    setIsResumingRegistration(false);
    if (draft && role === 'CLIENT') {
      setProfileData((prev) => ({
        fullName: draft.fullName,
        emailAddress: draft.emailAddress || draft.email,
        mobileNumber: phone,
        companyPhone: draft.companyPhone || '',
        designation: draft.designation || prev?.designation || '',
        department: prev?.department || '',
        companyName: draft.companyName || prev?.companyName || '',
        gstNumber: prev?.gstNumber || '',
        businessType: prev?.businessType || '',
      }));
      // Move directly to Step 2: Business Details!
      setCurrentScreen('CLIENT_BUSINESS_DETAILS');
      return;
    } else if (role === 'VENDOR') {
      setCurrentScreen('VENDOR_REGISTRATION');
      return;
    } else if (role === 'DRIVER') {
      setCurrentScreen('DRIVER_REGISTRATION');
      return;
    }
  };

  // 05. OTP Callbacks
  const handleOtpVerifiedExistingUser = async (role: MobileRole, profile: any, accountStatus?: string) => {
    setSelectedRole(role);
    const cleanPhone = (mobileNumber || profile?.mobile || session?.mobile || '').replace(/[^0-9]/g, '').slice(-10);
    if (cleanPhone) setMobileNumber(cleanPhone);

    const resolvedId =
      profile?.clientId ||
      profile?.vendorId ||
      profile?.driverId ||
      profile?.id ||
      registeredClientId ||
      `${role.toLowerCase()}-${cleanPhone}`;

    const rawStatus = accountStatus || profile?.status || 'PENDING';
    const normalizedStatus = role === 'CLIENT'
      ? (rawStatus === 'APPROVED' ? 'APPROVED' : rawStatus === 'REJECTED' ? 'REJECTED' : rawStatus === 'CORRECTIONS_REQUESTED' ? 'CORRECTIONS_REQUESTED' : 'PENDING_APPROVAL')
      : ((rawStatus === 'ACTIVE' || rawStatus === 'APPROVED') ? 'APPROVED' : rawStatus);

    const activeSession: AuthSessionData = {
      userId: resolvedId,
      clientId: resolvedId,
      clientCode: resolvedId,
      mobile: cleanPhone || mobileNumber,
      role,
      fullName: profile?.name || profile?.fullName || `${role} User`,
      companyName: profile?.company || profile?.companyName || (role === 'CLIENT' ? 'Client Enterprise' : 'Transport Firm'),
      email: profile?.email || profile?.emailAddress,
      designation: profile?.designation,
      department: profile?.department,
      address: profile?.address || profile?.registeredAddress,
      city: profile?.city,
      state: profile?.state,
      pincode: profile?.pincode,
      gstin: profile?.gstin || profile?.gstNumber,
      pan: profile?.pan,
      token: 'auth-session-' + Date.now(),
      createdAt: new Date().toISOString(),
      accountStatus: normalizedStatus,
      isRegistrationComplete: true,
    };
    await authService.saveSession(activeSession);
    setSession(activeSession);
    // Trigger login notification pop-up & pre-fetch role-specific data
    triggerLoginNotification(activeSession);

    if (role === 'CLIENT') {
      setRegisteredClientId(resolvedId);
      if (normalizedStatus === 'APPROVED') {
        routeRoleDestination(role);
      } else {
        setCurrentScreen('CLIENT_REG_CONFIRM');
      }
    } else if (role === 'VENDOR') {
      setRegisteredVendorId(resolvedId);
      if (normalizedStatus === 'APPROVED') {
        routeRoleDestination(role);
      } else {
        setCurrentScreen('VENDOR_VERIFICATION_STATUS');
      }
    } else if (role === 'DRIVER') {
      setRegisteredDriverId(resolvedId);
      if (normalizedStatus === 'APPROVED') {
        routeRoleDestination(role);
      } else {
        setCurrentScreen('DRIVER_VERIFICATION_STATUS');
      }
    }

    setIsResumingRegistration(false);
  };

  const handleOtpVerifiedNewUser = async () => {
    setIsResumingRegistration(false);
    const cleanPhone = (mobileNumber || pendingRegistration?.targetPhone || '').replace(/[^0-9]/g, '').slice(-10);

    // If an application was submitted through the Review -> OTP verification flow:
    if (pendingRegistration) {
      if (pendingRegistration.role === 'CLIENT' && pendingRegistration.clientSubmissionData) {
        try {
          const sub = pendingRegistration.clientSubmissionData;
          const result = await clientService.submitCompleteRegistration(sub);
          const resolvedId = result.clientCode || result.companyId || `CLI-${Date.now()}`;
          setRegisteredClientId(resolvedId);

          const newSession: AuthSessionData = {
            userId: resolvedId,
            clientId: resolvedId,
            clientCode: resolvedId,
            mobile: cleanPhone,
            role: 'CLIENT',
            fullName: sub.fullName,
            companyName: sub.companyName,
            email: sub.emailAddress || sub.email,
            designation: sub.designation,
            department: sub.department,
            address: sub.registeredAddress,
            city: sub.city,
            state: sub.state,
            pincode: sub.pincode,
            gstin: sub.gstin,
            pan: sub.pan,
            businessType: sub.businessType,
            token: 'auth-session-client-' + Date.now(),
            createdAt: new Date().toISOString(),
            accountStatus: 'PENDING_APPROVAL',
            isRegistrationComplete: true,
          };
          await authService.saveSession(newSession);
          setSession(newSession);
          triggerLoginNotification(newSession);

          await clientService.clearRegistrationDraft();
          setPendingRegistration(null);
          // Navigate to Client Registration Confirmation screen awaiting Admin review & approval
          setCurrentScreen('CLIENT_REG_CONFIRM');
          return;
        } catch (err: any) {
          Alert.alert('Registration Submission Error', err.message || 'Failed to submit client application.');
          setCurrentScreen('CLIENT_REG_REVIEW');
          return;
        }
      } else if (pendingRegistration.role === 'VENDOR' && pendingRegistration.vendorFormData) {
        try {
          const result = await vendorService.submitVendorRegistration(pendingRegistration.vendorFormData, pendingRegistration.targetPhone);
          const vId = result.vendorId || result.applicationNumber || `VND-${Date.now()}`;
          setRegisteredVendorId(vId);
          setVendorApplicationNumber(result.applicationNumber || vId);

          const newSession: AuthSessionData = {
            userId: vId,
            mobile: cleanPhone || pendingRegistration.targetPhone,
            role: 'VENDOR',
            fullName: pendingRegistration.vendorFormData.contactPerson || pendingRegistration.vendorFormData.transporterName || pendingRegistration.vendorFormData.companyName || 'Transporter',
            companyName: pendingRegistration.vendorFormData.transporterName || pendingRegistration.vendorFormData.companyName || 'Transport Enterprise',
            token: 'auth-session-vendor-' + Date.now(),
            createdAt: new Date().toISOString(),
            accountStatus: 'PENDING',
            isRegistrationComplete: true,
          };
          await authService.saveSession(newSession);
          setSession(newSession);
          triggerLoginNotification(newSession);

          await vendorService.clearDraftForm();
          setPendingRegistration(null);
          // Navigate to verification status screen awaiting admin review
          setCurrentScreen('VENDOR_VERIFICATION_STATUS');
          return;
        } catch (err: any) {
          Alert.alert('Registration Submission Error', err.message || 'Failed to submit vendor application.');
          setCurrentScreen('VENDOR_APPLICATION_REVIEW');
          return;
        }
      } else if (pendingRegistration.role === 'DRIVER' && pendingRegistration.driverSubmissionData) {
        try {
          const result = await driverService.submitDriverRegistration(pendingRegistration.driverSubmissionData, pendingRegistration.targetPhone);
          const dId = result.driverId || result.applicationNumber || `DRV-${Date.now()}`;
          setRegisteredDriverId(dId);
          setDriverApplicationNumber(result.applicationNumber || dId);

          const newSession: AuthSessionData = {
            userId: dId,
            mobile: cleanPhone,
            role: 'DRIVER',
            fullName: pendingRegistration.driverSubmissionData.fullName,
            companyName: pendingRegistration.driverSubmissionData.selectedVendorName || 'Transport Firm',
            token: 'auth-session-driver-' + Date.now(),
            createdAt: new Date().toISOString(),
            accountStatus: 'PENDING',
            isRegistrationComplete: true,
            driverId: dId,
          };
          await authService.saveSession(newSession);
          setSession(newSession);
          triggerLoginNotification(newSession);

          await driverService.clearDraftForm();
          try {
            await AsyncStorage.removeItem('@necl_driver_draft_uris');
          } catch { }
          setPendingRegistration(null);
          // Route to verification status — admin must approve before driver can access dashboard
          setCurrentScreen('DRIVER_VERIFICATION_STATUS');
          return;
        } catch (err: any) {
          Alert.alert('Registration Submission Error', err.message || 'Failed to submit driver application.');
          setCurrentScreen('DRIVER_REGISTRATION');
          return;
        }
      }
    }

    // For new users without pending registration, route to their mandatory role registration flow
    const resolvedId = `${selectedRole.toLowerCase()}-${cleanPhone}`;
    const initialSession: AuthSessionData = {
      userId: resolvedId,
      mobile: cleanPhone,
      role: selectedRole,
      fullName: `${selectedRole} User`,
      companyName: selectedRole === 'CLIENT' ? 'Client Enterprise' : 'Transport Firm',
      token: 'auth-session-' + selectedRole.toLowerCase() + '-' + Date.now(),
      createdAt: new Date().toISOString(),
      accountStatus: 'PENDING_APPROVAL',
      isRegistrationComplete: false,
    };
    await authService.saveSession(initialSession);
    setSession(initialSession);

    if (selectedRole === 'CLIENT') {
      setCurrentScreen('CLIENT_PROFILE');
    } else if (selectedRole === 'VENDOR') {
      setCurrentScreen('VENDOR_REGISTRATION');
    } else {
      setCurrentScreen('DRIVER_REGISTRATION');
    }
  };

  const handleShowTermsNotice = () => {
    Alert.alert(
      'Terms & Privacy Policy',
      'TRUCKS Logistics Platform\n\n' +
      '• Commercial Carriage: All cargo movements strictly adhere to Carriage by Road Act 2007 guidelines.\n' +
      '• Digital POD: Consignees confirm digital delivery sign-off and verification within 24 hours.\n' +
      '• Telematics & Security: Real-time GPS tracking is active solely during active trips for safety and ETA accuracy.\n' +
      '• Privacy & Compliance: KYC and billing credentials are encrypted and never shared with third parties.',
      [{ text: 'Close', style: 'default' }]
    );
  };

  // 18. Secure Logout & Session Termination
  const handleLogout = async () => {
    try {
      await AsyncStorage.removeItem('@necl_last_active_screen');
    } catch {}
    await authService.clearSession();
    setSession(null);
    setMobileNumber('');
    setRegisteredVendorId('');
    setRegisteredClientId('');
    setRegisteredDriverId('');
    setActiveDriverTripId('');
    setActiveVendorTripId('');
    setActiveBookingId('');
    setActiveRequirementId('');
    setSelectedVendorRequirement(null);
    setSelectedVendorQuotation(null);
    setSelectedVendorBooking(null);
    setSelectedNotification(null);
    setIsResumingRegistration(false);
    setPendingRegistration(null);
    setCurrentScreen('LOGIN');
  };

  const isLightStatusBar = currentScreen === 'ONBOARDING';

  return (
    <MobileErrorBoundary>
      <View style={styles.rootContainer}>
      <StatusBar
        style={isLightStatusBar ? 'light' : 'dark'}
        backgroundColor={isLightStatusBar ? '#0A1931' : '#FFFFFF'}
        translucent={false}
      />

      {liveInAppNotif && (
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={() => {
            setLiveInAppNotif(null);
            setCurrentScreen('NOTIFICATIONS');
          }}
          style={{
            backgroundColor: '#0A1931',
            borderBottomWidth: 2,
            borderBottomColor: '#F05A22',
            paddingHorizontal: 16,
            paddingVertical: 12,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            zIndex: 120,
          }}
        >
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '800' }} numberOfLines={1}>
              {liveInAppNotif.title}
            </Text>
            <Text style={{ color: '#CBD5E1', fontSize: 11.5, marginTop: 2 }} numberOfLines={2}>
              {liveInAppNotif.body}
            </Text>
          </View>
          <Text style={{ color: '#F05A22', fontSize: 12, fontWeight: '800' }}>View</Text>
        </TouchableOpacity>
      )}

      {isResumingRegistration &&
        !session?.isRegistrationComplete &&
        session?.accountStatus !== 'APPROVED' &&
        session?.accountStatus !== 'ACTIVE' &&
        session?.accountStatus !== 'PENDING' &&
        (currentScreen.startsWith('CLIENT_') ||
          currentScreen.startsWith('VENDOR_') ||
          currentScreen.startsWith('DRIVER_') ||
          currentScreen === 'REGISTRATION') &&
        !currentScreen.includes('DASHBOARD') &&
        !currentScreen.includes('STATUS') &&
        !currentScreen.includes('CONFIRM') &&
        !currentScreen.includes('REQUIREMENTS') &&
        !currentScreen.includes('TRIP') &&
        !currentScreen.includes('FLEET') && (
          <View style={styles.resumingBanner}>
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Clock size={16} color="#D97706" />
              <Text style={styles.resumingBannerText}>
                Complete Your Registration: Resume remaining required registration steps and submit for TRUCKS verification.
              </Text>
            </View>
            <TouchableOpacity onPress={() => setIsResumingRegistration(false)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <X size={16} color="#92400E" />
            </TouchableOpacity>
          </View>
        )}

      {/* Screen 01: SPLASH SCREEN */}
      {currentScreen === 'SPLASH' && (
        <SplashScreen
          onSessionFound={handleSessionFoundFromSplash}
          onFirstTimeUser={() => setCurrentScreen('LOGIN')}
          onReturningUser={() => setCurrentScreen('LOGIN')}
        />
      )}

      {/* Screen 02: ONBOARDING SCREEN */}
      {currentScreen === 'ONBOARDING' && (
        <OnboardingScreen
          onFinishOnboarding={() => setCurrentScreen('LOGIN')}
          onSkip={() => setCurrentScreen('LOGIN')}
        />
      )}

      {/* Screen 03: LOGIN SCREEN */}
      {currentScreen === 'LOGIN' && (
        <LoginScreen
          initialMobile={mobileNumber}
          selectedRole={selectedRole}
          onBack={() => setCurrentScreen('SPLASH')}
          onContinueToOtp={handleLoginContinueToOtp}
          onLoginSuccess={handleDirectLoginSuccess}
          onRoleChanged={(r) => setSelectedRole(r)}
          onRegisterPress={() => handleNavigateToRoleRegistration(selectedRole, mobileNumber)}
          onNavigateToRegistration={(r, m) => handleNavigateToRoleRegistration(r, m)}
        />
      )}

      {/* Screen 04: REGISTRATION SCREEN */}
      {currentScreen === 'REGISTRATION' && (
        <RegistrationScreen
          initialRole={selectedRole}
          onBack={() => setCurrentScreen('LOGIN')}
          onGoToLogin={() => setCurrentScreen('LOGIN')}
          onRegisterSuccess={handleRegisterSuccess}
          onViewTerms={handleShowTermsNotice}
        />
      )}

      {/* Screen 05: OTP VERIFICATION SCREEN */}
      {currentScreen === 'OTP' && (
        <OtpScreen
          role={selectedRole}
          mobileNumber={mobileNumber}
          testCode={testOtpCode}
          purpose={otpPurpose}
          onBack={() => {
            if (otpPurpose === 'REGISTRATION') {
              if (selectedRole === 'CLIENT') {
                setCurrentScreen('CLIENT_REG_REVIEW');
              } else if (selectedRole === 'VENDOR') {
                setCurrentScreen('VENDOR_APPLICATION_REVIEW');
              } else {
                setCurrentScreen('DRIVER_REGISTRATION');
              }
            } else {
              setCurrentScreen('LOGIN');
            }
          }}
          onVerifiedNewUser={handleOtpVerifiedNewUser}
          onVerifiedExistingUser={handleOtpVerifiedExistingUser}
        />
      )}

      {/* Screen 11 / Screen 6: REGISTRATION AND ACCOUNT STATUS SCREEN */}
      {currentScreen === 'REGISTRATION_STATUS' && (
        <RegistrationStatusScreen
          userRole={selectedRole}
          userId={mobileNumber || session?.mobile || session?.userId || registeredClientId}
          onApprovedContinue={async (approvedData?: any) => {
            const checkPhone = (mobileNumber || session?.mobile || approvedData?.mobile || '').replace(/[^0-9]/g, '').slice(-10);
            let targetComp = approvedData?.companyName || businessDetails?.companyName || profileData?.companyName || 'Enterprise Partner';
            let targetCode = approvedData?.clientCode || approvedData?.companyId || registeredClientId || 'CLI-APPROVED';
            let targetName = approvedData?.fullName || profileData?.fullName || 'Client Representative';

            let statusRes = approvedData;
            if (!statusRes || statusRes.status !== 'APPROVED') {
              if (checkPhone) {
                statusRes = await clientService.getClientAccountStatus(checkPhone, true);
              }
            }

            if (selectedRole === 'CLIENT') {
              if (!statusRes || statusRes.status !== 'APPROVED') {
                Alert.alert(
                  'Verification Pending',
                  'Your client account is currently under compliance review. The dashboard will be unlocked once approved by Admin.'
                );
                return;
              }
            }

            if (statusRes && statusRes.status === 'APPROVED') {
              if (statusRes.companyName) targetComp = statusRes.companyName;
              if (statusRes.clientCode || statusRes.companyId) targetCode = statusRes.clientCode || statusRes.companyId || 'CLI-APPROVED';
              if (statusRes.fullName) targetName = statusRes.fullName;
            }

            const newSession: AuthSessionData = {
              userId: targetCode,
              clientId: targetCode,
              clientCode: targetCode,
              mobile: checkPhone || mobileNumber || session?.mobile,
              role: 'CLIENT',
              fullName: targetName,
              companyName: targetComp,
              email: profileData?.emailAddress || statusRes?.email || session?.email,
              designation: profileData?.designation || statusRes?.designation || session?.designation,
              department: profileData?.department || statusRes?.department || session?.department,
              address: businessDetails?.registeredAddress || statusRes?.registeredAddress || session?.address,
              city: businessDetails?.city || statusRes?.city || session?.city,
              state: businessDetails?.state || statusRes?.state || session?.state,
              pincode: businessDetails?.pincode || statusRes?.pincode || session?.pincode,
              gstin: businessDetails?.gstin || statusRes?.gstin || session?.gstin,
              pan: businessDetails?.pan || statusRes?.pan || session?.pan,
              businessType: businessDetails?.businessType || session?.businessType,
              token: 'auth-session-approved-' + Date.now(),
              createdAt: new Date().toISOString(),
              accountStatus: 'APPROVED',
              isRegistrationComplete: true,
            };
            setSession(newSession);
            await authService.saveSession(newSession);
            if (checkPhone) {
              verifiedClientPhoneRef.current = checkPhone;
            }

            if (selectedRole === 'CLIENT') {
              setCurrentScreen('CLIENT_DASHBOARD');
            } else if (selectedRole === 'VENDOR') {
              setCurrentScreen('VENDOR_DASHBOARD');
            } else {
              setCurrentScreen('DRIVER_DASHBOARD');
            }
          }}
          onFixCorrections={() => setCurrentScreen('CLIENT_DOC_UPLOAD')}
          onOpenSupport={() => setCurrentScreen('HELP_SUPPORT')}
          onBack={() => (session ? setCurrentScreen('PROFILE') : setCurrentScreen('LOGIN'))}
        />
      )}

      {/* Screen: WELCOME TO NECL SUCCESS SCREEN */}
      {currentScreen === 'WELCOME_TO_NECL' && (
        <WelcomeToNeclScreen
          role={selectedRole}
          companyName={welcomeData.companyName}
          accountCode={welcomeData.accountCode}
          userName={welcomeData.userName}
          onContinueToDashboard={() => {
            if (selectedRole === 'CLIENT') {
              setCurrentScreen('CLIENT_DASHBOARD');
            } else if (selectedRole === 'VENDOR') {
              setCurrentScreen('VENDOR_DASHBOARD');
            } else if (selectedRole === 'DRIVER') {
              setCurrentScreen('DRIVER_DASHBOARD');
            } else {
              routeRoleDestination(selectedRole);
            }
          }}
        />
      )}

      {/* Screen 12: PROFILE SCREEN */}
      {currentScreen === 'PROFILE' && (
        <ProfileScreen
          session={session}
          onBack={() => routeRoleDestination(selectedRole)}
          onNavigateToEditProfile={() => setCurrentScreen('EDIT_PROFILE')}
          onNavigateToSavedAddresses={() => setCurrentScreen('SAVED_ADDRESSES')}
          onNavigateToNotifications={() => setCurrentScreen('NOTIFICATIONS')}
          onNavigateToSettings={() => setCurrentScreen('SETTINGS')}
          onNavigateToRegistrationStatus={() => setCurrentScreen('REGISTRATION_STATUS')}
          onNavigateToHelpSupport={() => setCurrentScreen('HELP_SUPPORT')}
          onNavigateToTerms={handleShowTermsNotice}
          onLogoutConfirm={handleLogout}
        />
      )}

      {/* Screen 13: EDIT PROFILE SCREEN */}
      {currentScreen === 'EDIT_PROFILE' && (
        <EditProfileScreen
          session={session}
          onBack={() => setCurrentScreen('PROFILE')}
          onProfileUpdated={(updated) => setSession(updated)}
          onNavigateToSavedAddresses={() => setCurrentScreen('SAVED_ADDRESSES')}
        />
      )}

      {/* Screen 14 / Screen 25: NOTIFICATIONS SCREEN */}
      {currentScreen === 'NOTIFICATIONS' && (
        <NotificationsScreen
          role={selectedRole}
          onBack={() =>
            navigateBack(
              selectedRole === 'CLIENT'
                ? 'CLIENT_DASHBOARD'
                : selectedRole === 'VENDOR'
                  ? 'VENDOR_DASHBOARD'
                  : selectedRole === 'DRIVER'
                    ? 'DRIVER_DASHBOARD'
                    : 'PROFILE'
            )
          }
          onSelectNotification={(item) => {
            setSelectedNotification(item);
            setCurrentScreen('NOTIFICATION_DETAILS');
          }}
          onNavigateToRequirement={(reqId) => {
            setActiveRequirementId(reqId);
            if (selectedRole === 'VENDOR') {
              setCurrentScreen('VENDOR_REQUIREMENT_DETAILS');
            } else {
              setCurrentScreen('REQUIREMENT_DETAILS');
            }
          }}
          onNavigateToQuotations={(reqId) => {
            if (reqId) setActiveRequirementId(reqId);
            if (selectedRole === 'VENDOR') {
              setCurrentScreen('VENDOR_MY_QUOTATIONS');
            } else {
              setCurrentScreen('QUOTATIONS_LIST');
            }
          }}
          onNavigateToBooking={(bookingId) => {
            setActiveBookingId(bookingId);
            if (selectedRole === 'VENDOR') {
              setCurrentScreen('VENDOR_BOOKING_DETAILS');
            } else {
              setCurrentScreen('BOOKING_DETAILS');
            }
          }}
          onNavigateToTracking={(tripOrBookingId) => {
            if (selectedRole === 'VENDOR') {
              setActiveVendorTripId(tripOrBookingId);
              setCurrentScreen('VENDOR_TRIP_DETAILS');
              return;
            }
            setActiveTrackingId(tripOrBookingId);
            setActiveBookingId(tripOrBookingId);
            setTrackingReturnScreen('NOTIFICATIONS');
            setCurrentScreen('SHIPMENT_TRACKING');
          }}
          onNavigateToPOD={(tripOrBookingId) => {
            if (selectedRole === 'VENDOR') {
              setActiveVendorTripId(tripOrBookingId);
              setCurrentScreen('VENDOR_TRIP_DOCUMENTS');
              return;
            }
            setActiveTrackingId(tripOrBookingId);
            setActiveBookingId(tripOrBookingId);
            setTrackingReturnScreen('NOTIFICATIONS');
            setCurrentScreen('PROOF_OF_DELIVERY');
          }}
          onNavigateToInvoices={(bookingId) => {
            if (bookingId) setActiveBookingId(bookingId);
            if (selectedRole === 'VENDOR') {
              setCurrentScreen('VENDOR_BOOKING_DETAILS');
            } else {
              setCurrentScreen('BOOKING_DETAILS');
            }
          }}
          onNavigateToVendorTripDocs={(tripId) => {
            setActiveVendorTripId(tripId);
            setCurrentScreen('VENDOR_TRIP_DOCUMENTS');
          }}
          onNavigateToVendorTripDetails={(tripId) => {
            setActiveVendorTripId(tripId);
            setCurrentScreen('VENDOR_TRIP_DETAILS');
          }}
          onNavigateToDocumentCorrection={() => {
            if (selectedRole === 'VENDOR') {
              setCurrentScreen('VENDOR_DOC_CORRECTION');
            } else if (selectedRole === 'DRIVER') {
              setCurrentScreen('DRIVER_DOC_CORRECTION');
            } else {
              setCurrentScreen('CLIENT_DOC_UPLOAD');
            }
          }}
        />
      )}

      {/* Screen 15: NOTIFICATION DETAILS SCREEN */}
      {currentScreen === 'NOTIFICATION_DETAILS' && selectedNotification && (
        <NotificationDetailsScreen
          notification={selectedNotification}
          onBack={() => setCurrentScreen('NOTIFICATIONS')}
          onViewRelatedRecord={(refId) => {
            const targetRef = refId || selectedNotification.refId;
            const category = selectedNotification.category;
            const entityType = selectedNotification.entityType;

            if (entityType === 'REQUIREMENT' || targetRef?.startsWith('REQ')) {
              if (targetRef) setActiveRequirementId(targetRef);
              if (selectedRole === 'VENDOR') {
                setCurrentScreen('VENDOR_REQUIREMENT_DETAILS');
              } else {
                setCurrentScreen('REQUIREMENT_DETAILS');
              }
            } else if (entityType === 'QUOTATION' || category === 'quotation') {
              if (targetRef) setActiveRequirementId(targetRef);
              if (selectedRole === 'VENDOR') {
                setCurrentScreen('VENDOR_MY_QUOTATIONS');
              } else {
                setCurrentScreen('QUOTATIONS_LIST');
              }
            } else if (entityType === 'BOOKING' || targetRef?.startsWith('BOK') || targetRef?.startsWith('BK')) {
              if (targetRef) setActiveBookingId(targetRef);
              if (selectedRole === 'VENDOR') {
                setCurrentScreen('VENDOR_BOOKING_DETAILS');
              } else {
                setCurrentScreen('BOOKING_DETAILS');
              }
            } else if (
              entityType === 'TRIP' ||
              targetRef?.startsWith('TRP') ||
              targetRef?.startsWith('NEC') ||
              targetRef?.startsWith('SHP') ||
              category === 'shipment'
            ) {
              if (selectedRole === 'VENDOR') {
                setActiveVendorTripId(targetRef || '');
                setCurrentScreen('VENDOR_TRIP_DETAILS');
              } else {
                setActiveTrackingId(targetRef || selectedNotification.id);
                if (targetRef) setActiveBookingId(targetRef);
                setTrackingReturnScreen('NOTIFICATIONS');
                setCurrentScreen('SHIPMENT_TRACKING');
              }
            } else if (
              entityType === 'DOCUMENT_REJECTED' ||
              category === 'document_correction' ||
              selectedNotification.title?.toLowerCase().includes('reject') ||
              selectedNotification.subtitle?.toLowerCase().includes('reject')
            ) {
              if (selectedRole === 'VENDOR') {
                setCurrentScreen('VENDOR_DOC_CORRECTION');
              } else if (selectedRole === 'DRIVER') {
                setCurrentScreen('DRIVER_DOC_CORRECTION');
              } else {
                setCurrentScreen('CLIENT_DOC_UPLOAD');
              }
            } else if (entityType === 'POD' || category === 'document') {
              if (selectedRole === 'VENDOR') {
                setActiveVendorTripId(targetRef || '');
                setCurrentScreen('VENDOR_TRIP_DOCUMENTS');
              } else {
                setActiveTrackingId(targetRef || selectedNotification.id);
                if (targetRef) setActiveBookingId(targetRef);
                setTrackingReturnScreen('NOTIFICATIONS');
                setCurrentScreen('PROOF_OF_DELIVERY');
              }
            } else if (entityType === 'INVOICE' || category === 'payment') {
              if (targetRef) setActiveBookingId(targetRef);
              setCurrentScreen('BOOKING_DETAILS');
            } else {
              if (selectedRole === 'VENDOR') {
                setCurrentScreen('VENDOR_DASHBOARD');
              } else if (selectedRole === 'DRIVER') {
                setCurrentScreen('DRIVER_DASHBOARD');
              } else {
                setCurrentScreen('CLIENT_DASHBOARD');
              }
            }
          }}
        />
      )}

      {/* Screen 16: SETTINGS SCREEN */}
      {currentScreen === 'SETTINGS' && (
        <SettingsScreen
          role={selectedRole}
          hideBiometrics={selectedRole === 'CLIENT'}
          onBack={() =>
            navigateBack(
              selectedRole === 'DRIVER' ? 'DRIVER_DASHBOARD' : 'PROFILE'
            )
          }
          onNavigateToTerms={handleShowTermsNotice}
          onNavigateToSupport={() => navigateTo('HELP_SUPPORT')}
        />
      )}

      {/* Screen 17 / Screen 26: HELP & SUPPORT SCREEN */}
      {currentScreen === 'HELP_SUPPORT' && (
        <HelpSupportScreen
          session={session}
          onBack={() =>
            navigateBack(
              selectedRole === 'CLIENT'
                ? 'CLIENT_DASHBOARD'
                : selectedRole === 'VENDOR'
                  ? 'VENDOR_DASHBOARD'
                  : selectedRole === 'DRIVER'
                    ? 'DRIVER_DASHBOARD'
                    : 'PROFILE'
            )
          }
        />
      )}



      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* CLIENT MODULE SCREENS 1 TO 24                                       */}
      {/* ─────────────────────────────────────────────────────────────────── */}

      {/* Screen 1: Client Profile Setup */}
      {currentScreen === 'CLIENT_PROFILE' && (
        <ClientProfileSetupScreen
          initialMobile={mobileNumber}
          initialData={profileData || undefined}
          onBack={() => {
            setProfileData(undefined);
            setBusinessDetails(undefined);
            setClientDocuments([]);
            setCurrentScreen('LOGIN');
          }}
          onSuccess={async (data) => {
            setProfileData(data);
            await clientService.saveActiveRegistrationStep(1, { profileData: data, mobile: mobileNumber });
            setCurrentScreen('CLIENT_BUSINESS_DETAILS');
          }}
        />
      )}

      {/* Screen 2: Client Business Details */}
      {currentScreen === 'CLIENT_BUSINESS_DETAILS' && (
        <ClientBusinessDetailsScreen
          initialCompanyName={profileData?.companyName}
          initialDetails={businessDetails || undefined}
          onBack={() => setCurrentScreen('CLIENT_PROFILE')}
          onContinue={async (details) => {
            setBusinessDetails(details);
            await clientService.saveActiveRegistrationStep(2, { profileData, businessDetails: details, mobile: mobileNumber });
            setCurrentScreen('CLIENT_DOC_UPLOAD');
          }}
        />
      )}

      {/* Screen 3: Client Document Upload */}
      {currentScreen === 'CLIENT_DOC_UPLOAD' && (
        <ClientDocumentUploadScreen
          businessType={businessDetails?.businessType}
          companyName={businessDetails?.companyName}
          initialDocuments={clientDocuments}
          onBack={() => setCurrentScreen('CLIENT_BUSINESS_DETAILS')}
          onContinue={async (docs) => {
            setClientDocuments(docs);
            await clientService.saveActiveRegistrationStep(3, { profileData, businessDetails, documents: docs, mobile: mobileNumber });
            setCurrentScreen('CLIENT_REG_REVIEW');
          }}
        />
      )}

      {/* Screen 4: Client Registration Review */}
      {currentScreen === 'CLIENT_REG_REVIEW' && (
        <ClientRegistrationReviewScreen
          profileData={
            profileData || {
              fullName: 'Enterprise Representative',
              mobileNumber,
              emailAddress: 'logistics@enterprise.in',
              designation: 'Logistics Manager',
              department: 'Supply Chain',
              companyName: businessDetails?.companyName || 'Enterprise Partner',
              gstNumber: businessDetails?.gstin || '',
              businessType: businessDetails?.businessType || 'Private Limited',
            }
          }
          businessDetails={
            businessDetails || {
              companyName: profileData?.companyName || 'Enterprise Partner',
              gstin: profileData?.gstNumber || '',
              pan: '',
              businessType: profileData?.businessType || 'Private Limited',
              registeredAddress: 'Industrial Zone',
              city: 'Guwahati',
              state: 'Assam',
              pincode: '781001',
            }
          }
          documents={clientDocuments}
          onBack={() => setCurrentScreen('CLIENT_DOC_UPLOAD')}
          onEditContact={() => setCurrentScreen('CLIENT_PROFILE')}
          onEditBusiness={() => setCurrentScreen('CLIENT_BUSINESS_DETAILS')}
          onEditDocuments={() => setCurrentScreen('CLIENT_DOC_UPLOAD')}
          onProceedToOtp={(data) => {
            setPendingRegistration({
              role: 'CLIENT',
              targetPhone: data.targetPhone,
              clientSubmissionData: data.submissionData,
            });
            setMobileNumber(data.targetPhone);
            setSelectedRole('CLIENT');
            setOtpPurpose('REGISTRATION');
            setTestOtpCode(data.testCode || '123456');
            setCurrentScreen('OTP');
          }}
          onSubmitSuccess={(assignedId) => {
            setRegisteredClientId(assignedId);
            setBusinessDetails((prev) => ({
              ...prev!,
              submittedAt: new Date().toISOString(),
            }));
            setCurrentScreen('CLIENT_REG_CONFIRM');
          }}
        />
      )}

      {/* Screen 5: Client Registration Confirmation */}
      {currentScreen === 'CLIENT_REG_CONFIRM' && (
        <ClientRegistrationConfirmationScreen
          clientId={registeredClientId}
          mobileNumber={mobileNumber || session?.mobile}
          businessDetails={businessDetails}
          onTrackStatus={() => setCurrentScreen('REGISTRATION_STATUS')}
          onFixCorrections={() => setCurrentScreen('CLIENT_DOC_UPLOAD')}
          onGoToDashboard={async (approvedData?: any) => {
            const checkPhone = (mobileNumber || session?.mobile || approvedData?.mobile || '').replace(/[^0-9]/g, '').slice(-10);
            let targetComp = approvedData?.companyName || businessDetails?.companyName || profileData?.companyName || 'Enterprise Partner';
            let targetCode = approvedData?.clientCode || approvedData?.companyId || registeredClientId || 'CLI-APPROVED';
            let targetName = approvedData?.fullName || profileData?.fullName || 'Client Representative';

            let statusRes = approvedData;
            if (!statusRes || statusRes.status !== 'APPROVED') {
              if (checkPhone) {
                statusRes = await clientService.getClientAccountStatus(checkPhone, true);
              }
            }

            if (selectedRole === 'CLIENT') {
              if (!statusRes || statusRes.status !== 'APPROVED') {
                Alert.alert(
                  'Verification Pending',
                  'Your client account is currently under compliance review. The dashboard will be unlocked once approved by Admin.'
                );
                return;
              }
            }

            if (statusRes && statusRes.status === 'APPROVED') {
              if (statusRes.companyName) targetComp = statusRes.companyName;
              if (statusRes.clientCode || statusRes.companyId) targetCode = statusRes.clientCode || statusRes.companyId || 'CLI-APPROVED';
              if (statusRes.fullName) targetName = statusRes.fullName;
            }

            const newSession: AuthSessionData = {
              userId: targetCode,
              clientId: targetCode,
              clientCode: targetCode,
              mobile: checkPhone || mobileNumber || session?.mobile,
              role: 'CLIENT',
              fullName: targetName,
              companyName: targetComp,
              email: profileData?.emailAddress || statusRes?.email || session?.email,
              designation: profileData?.designation || statusRes?.designation || session?.designation,
              department: profileData?.department || statusRes?.department || session?.department,
              address: businessDetails?.registeredAddress || statusRes?.registeredAddress || session?.address,
              city: businessDetails?.city || statusRes?.city || session?.city,
              state: businessDetails?.state || statusRes?.state || session?.state,
              pincode: businessDetails?.pincode || statusRes?.pincode || session?.pincode,
              gstin: businessDetails?.gstin || statusRes?.gstin || session?.gstin,
              pan: businessDetails?.pan || statusRes?.pan || session?.pan,
              businessType: businessDetails?.businessType || session?.businessType,
              token: 'auth-session-approved-' + Date.now(),
              createdAt: new Date().toISOString(),
              accountStatus: 'APPROVED',
              isRegistrationComplete: true,
            };
            setSession(newSession);
            await authService.saveSession(newSession);
            if (checkPhone) {
              verifiedClientPhoneRef.current = checkPhone;
            }

            setCurrentScreen('CLIENT_DASHBOARD');
          }}
          onContactSupport={() => setCurrentScreen('HELP_SUPPORT')}
          onBackToLogin={() => setCurrentScreen('LOGIN')}
        />
      )}

      {/* Screen 7: Client Dashboard */}
      {currentScreen === 'CLIENT_DASHBOARD' && (
        <ClientDashboardScreen
          session={session}
          onLogout={handleLogout}
          onOpenProfile={() => navigateTo('PROFILE')}
          onNavigateToCreateRequirement={handleStartNewRequirement}
          onNavigateToRequirements={() => navigateTo('MY_REQUIREMENTS')}
          onNavigateToBookings={() => navigateTo('MY_SHIPMENTS')}
          onNavigateToShipments={() => navigateTo('MY_SHIPMENTS')}
          onNavigateToTracking={(trackId) => {
            setActiveTrackingId(trackId);
            setActiveBookingId(trackId);
            setTrackingReturnScreen('CLIENT_DASHBOARD');
            navigateTo('SHIPMENT_TRACKING');
          }}
          onNavigateToRequirementDetails={(reqId) => {
            setActiveRequirementId(reqId);
            navigateTo('REQUIREMENT_DETAILS');
          }}
          onNavigateToBookingDetails={(bId) => {
            setActiveBookingId(bId);
            setBookingReturnScreen('CLIENT_DASHBOARD');
            navigateTo('BOOKING_DETAILS');
          }}
          onNavigateToQuotations={(reqId) => {
            if (reqId) setActiveRequirementId(reqId);
            navigateTo('QUOTATIONS_LIST');
          }}
          onNavigateToPayments={() => navigateTo('MY_SHIPMENTS')}
          onNavigateToDocuments={(id) => {
            if (id) {
              setActiveTrackingId(id);
              setDocumentsReturnScreen('CLIENT_DASHBOARD');
              navigateTo('SHIPMENT_DOCUMENTS');
            } else {
              navigateTo('MY_SHIPMENTS');
            }
          }}
          onNavigateToSupport={() => navigateTo('HELP_SUPPORT')}
          onNavigateToSavedAddresses={() => navigateTo('SAVED_ADDRESSES')}
          onNavigateToNotifications={() => navigateTo('NOTIFICATIONS')}
        />
      )}

      {/* Screen 8: Create Transport Requirement */}
      {currentScreen === 'CREATE_REQUIREMENT' && (
        <CreateTransportRequirementScreen
          initialDraft={requirementDraft}
          clientId={session?.userId || registeredClientId}
          onBack={() => setCurrentScreen('CLIENT_DASHBOARD')}
          onNext={(draftUpdate) => {
            setRequirementDraft((prev) => ({ ...prev, ...draftUpdate }));
            setCurrentScreen('CARGO_DETAILS');
          }}
          onClearDraft={() => {
            setRequirementDraft(createFreshRequirementDraft());
          }}
        />
      )}

      {/* Screen 9: Cargo Details */}
      {currentScreen === 'CARGO_DETAILS' && (
        <CargoDetailsScreen
          initialDraft={requirementDraft}
          clientId={session?.userId || registeredClientId}
          onBack={() => setCurrentScreen('CREATE_REQUIREMENT')}
          onNext={(draftUpdate) => {
            setRequirementDraft((prev) => ({ ...prev, ...draftUpdate }));
            setCurrentScreen('PICKUP_DELIVERY_DETAILS');
          }}
        />
      )}

      {/* Screen 10: Pickup and Delivery Details */}
      {currentScreen === 'PICKUP_DELIVERY_DETAILS' && (
        <PickupDeliveryDetailsScreen
          initialDraft={requirementDraft}
          clientId={session?.userId || registeredClientId}
          onBack={() => setCurrentScreen('CARGO_DETAILS')}
          onNext={(draftUpdate) => {
            setRequirementDraft((prev) => ({ ...prev, ...draftUpdate }));
            setCurrentScreen('REQUIREMENT_REVIEW');
          }}
          onManageSavedAddresses={() => setCurrentScreen('SAVED_ADDRESSES')}
        />
      )}

      {/* Screen 11: Requirement Review */}
      {currentScreen === 'REQUIREMENT_REVIEW' && (
        <RequirementReviewScreen
          draft={requirementDraft}
          clientId={session?.userId || registeredClientId}
          onBack={() => setCurrentScreen('PICKUP_DELIVERY_DETAILS')}
          onEditStep={(step) => {
            if (step === 1) setCurrentScreen('CREATE_REQUIREMENT');
            else if (step === 2) setCurrentScreen('CARGO_DETAILS');
            else if (step === 3) setCurrentScreen('PICKUP_DELIVERY_DETAILS');
          }}
          onHelp={() => setCurrentScreen('HELP_SUPPORT')}
          onNavigateToFeature={(feat) => {
            if (feat === 'QUOTES') setCurrentScreen('QUOTATIONS_LIST');
            else if (feat === 'TRACKING') setCurrentScreen('MY_SHIPMENTS');
            else if (feat === 'DOCS') setCurrentScreen('MY_BOOKINGS');
            else if (feat === 'NOTIFICATIONS') setCurrentScreen('NOTIFICATIONS');
          }}
          onSubmitSuccess={(reqId) => {
            setActiveRequirementId(reqId);
            setRequirementDraft(createFreshRequirementDraft());
            const effectiveClientId = session?.userId || registeredClientId;
            clientService.clearTransportRequirementDraft(effectiveClientId).catch(() => {});
            setCurrentScreen('REQUIREMENT_CONFIRM');
          }}
        />
      )}

      {/* Screen 12: Requirement Submission Confirmation */}
      {currentScreen === 'REQUIREMENT_CONFIRM' && (
        <RequirementConfirmationScreen
          requirementId={activeRequirementId}
          draft={requirementDraft}
          onViewDetails={(id) => {
            setActiveRequirementId(id);
            setCurrentScreen('REQUIREMENT_DETAILS');
          }}
          onViewQuotations={(id) => {
            setActiveRequirementId(id);
            setCurrentScreen('QUOTATIONS_LIST');
          }}
          onGoToDashboard={() => setCurrentScreen('CLIENT_DASHBOARD')}
          onCreateAnother={handleStartNewRequirement}
        />
      )}

      {/* Screen 13: My Requirements */}
      {currentScreen === 'MY_REQUIREMENTS' && (
        <MyRequirementsScreen
          clientId={session?.userId || registeredClientId}
          onBack={() => navigateBack('CLIENT_DASHBOARD')}
          onSelectRequirement={(reqId) => {
            setActiveRequirementId(reqId);
            navigateTo('REQUIREMENT_DETAILS');
          }}
          onViewQuotations={(reqId) => {
            setActiveRequirementId(reqId);
            navigateTo('QUOTATIONS_LIST');
          }}
          onTrackShipment={(trackingId) => {
            setActiveTrackingId(trackingId);
            setActiveBookingId(trackingId);
            setTrackingReturnScreen('MY_REQUIREMENTS');
            navigateTo('SHIPMENT_TRACKING');
          }}
          onSelectBooking={(bookingId) => {
            setActiveBookingId(bookingId);
            navigateTo('BOOKING_DETAILS');
          }}
          onCreateNew={handleStartNewRequirement}
          onResumeDraft={(draftData) => {
            setRequirementDraft((prev) => ({ ...prev, ...draftData }));
            navigateTo('CREATE_REQUIREMENT');
          }}
          onNavigateToShipments={() => navigateTo('MY_SHIPMENTS')}
        />
      )}

      {/* Screen 14: Requirement Details */}
      {currentScreen === 'REQUIREMENT_DETAILS' && (
        <RequirementDetailsScreen
          requirementId={activeRequirementId}
          clientId={session?.userId || registeredClientId}
          onBack={() => navigateBack('MY_REQUIREMENTS')}
          onViewQuotations={(id) => {
            setActiveRequirementId(id);
            navigateTo('QUOTATIONS_LIST');
          }}
          onEditRequirement={(req) => {
            setRequirementDraft({
              draftId: req.id,
              vehicleTypeRequired: req.vehicle_type || '',
              loadingDatetime: req.loading_datetime || '',
              preferredLoadingDate: req.loading_datetime ? req.loading_datetime.split('T')[0] : '',
              materialType: req.material_type || '',
              requiredCapacityMt: req.required_capacity_mt || 0,
              packagingType: req.packaging_type || '',
              pickupAddress: req.pickup_address || '',
              pickupCity: req.pickup_city || req.pickup_address?.split(',')[0] || '',
              pickupPincode: req.pickup_pincode || '',
              destinationAddress: req.destination_address || '',
              destinationCity: req.destination_city || req.destination_address?.split(',')[0] || '',
              destinationPincode: req.destination_pincode || '',
              pickupContactName: req.pickup_contact_name || '',
              pickupContactPhone: req.pickup_contact_phone || '',
              dropContactName: req.drop_contact_name || '',
              dropContactPhone: req.drop_contact_phone || '',
              specialInstructions: req.special_instructions || '',
            });
            setCurrentScreen('CREATE_REQUIREMENT');
          }}
          onViewBooking={(bokId) => {
            setActiveBookingId(bokId);
            navigateTo('BOOKING_DETAILS');
          }}
          onViewTracking={(bookingOrTripId) => {
            setActiveTrackingId(bookingOrTripId);
            setActiveBookingId(bookingOrTripId);
            setTrackingReturnScreen('REQUIREMENT_DETAILS');
            navigateTo('SHIPMENT_TRACKING');
          }}
        />
      )}

      {/* Screen 15: Quotations List */}
      {currentScreen === 'QUOTATIONS_LIST' && (
        <QuotationsListScreen
          requirementId={activeRequirementId}
          clientId={session?.userId || registeredClientId}
          onBack={() => navigateBack('REQUIREMENT_DETAILS')}
          onCompare={(id, quotes) => {
            setActiveRequirementId(id);
            setActiveQuotations(quotes);
            navigateTo('QUOTATION_COMPARISON');
          }}
          onViewQuoteDetails={(quote) => {
            setSelectedQuotation(quote);
            navigateTo('QUOTATION_DETAILS');
          }}
          onAcceptAndBook={(quote) => {
            setSelectedQuotation(quote);
            navigateTo('QUOTATION_DETAILS');
          }}
        />
      )}

      {/* Screen 16: Quotation Comparison */}
      {currentScreen === 'QUOTATION_COMPARISON' && (
        <QuotationComparisonScreen
          requirementId={activeRequirementId}
          quotations={activeQuotations}
          onBack={() => setCurrentScreen('QUOTATIONS_LIST')}
          onSelectAndBook={(quote) => {
            setSelectedQuotation(quote);
            setCurrentScreen('QUOTATION_DETAILS');
          }}
          onViewQuoteDetails={(quote) => {
            setSelectedQuotation(quote);
            setCurrentScreen('QUOTATION_DETAILS');
          }}
        />
      )}

      {/* Screen 17: Quotation Details */}
      {currentScreen === 'QUOTATION_DETAILS' && (
        <QuotationDetailsScreen
          quotation={
            selectedQuotation || {
              id: 'QT-91028471-AS01',
              vendorName: 'Assam Bengal Roadways',
              rate: 32000,
              transitTimeDays: 3,
              vehicleType: '32 FT Multi-Axle (25 MT)',
              rating: 4.8,
              completedTrips: 184,
            }
          }
          requirementId={activeRequirementId}
          clientId={session?.userId || registeredClientId}
          onBack={() => setCurrentScreen('QUOTATIONS_LIST')}
          onBookingCreated={(bokId) => {
            setActiveBookingId(bokId);
            setActiveTrackingId(bokId);
            setBookingReturnScreen('MY_SHIPMENTS');
            setCurrentScreen('BOOKING_DETAILS');
          }}
        />
      )}

      {/* Screen 18: Booking Confirmation */}
      {currentScreen === 'BOOKING_CONFIRMATION' && (
        <BookingConfirmationScreen
          bookingId={activeBookingId}
          onViewBookingDetails={(id) => {
            setActiveBookingId(id);
            setCurrentScreen('BOOKING_DETAILS');
          }}
          onTrackShipment={(id) => {
            setActiveTrackingId(id);
            setTrackingReturnScreen('BOOKING_DETAILS');
            setCurrentScreen('SHIPMENT_TRACKING');
          }}
          onGoToMyBookings={() => setCurrentScreen('MY_BOOKINGS')}
          onGoToDashboard={() => setCurrentScreen('CLIENT_DASHBOARD')}
        />
      )}

      {/* Dedicated Shipments Screen */}
      {currentScreen === 'MY_SHIPMENTS' && (
        <MyShipmentsScreen
          clientId={session?.userId || registeredClientId}
          onBack={() => navigateBack('CLIENT_DASHBOARD')}
          onSelectShipment={(shipmentId) => {
            setActiveTrackingId(shipmentId);
            navigateTo('SHIPMENT_TRACKING');
          }}
          onTrackShipment={(shipmentId) => {
            setActiveTrackingId(shipmentId);
            navigateTo('SHIPMENT_TRACKING');
          }}
          onViewDocuments={(shipmentId) => {
            setActiveTrackingId(shipmentId);
            navigateTo('SHIPMENT_DOCUMENTS');
          }}
          onViewPod={(shipmentId) => {
            setActiveTrackingId(shipmentId);
            navigateTo('PROOF_OF_DELIVERY');
          }}
          onBookShipment={handleStartNewRequirement}
          onNavigateToBookingDetails={(bookingId) => {
            setActiveBookingId(bookingId);
            setBookingReturnScreen('MY_SHIPMENTS');
            navigateTo('BOOKING_DETAILS');
          }}
          onOpenProfile={() => navigateTo('PROFILE')}
          onNavigateToNotifications={() => navigateTo('NOTIFICATIONS')}
          onNavigateToRequirements={() => navigateTo('MY_REQUIREMENTS')}
        />
      )}

      {/* Screen 19: My Bookings (Migrated into Unified Shipments) */}
      {currentScreen === 'MY_BOOKINGS' && (
        <MyBookingsScreen
          clientId={session?.userId || registeredClientId}
          onBack={() => navigateBack('MY_SHIPMENTS')}
          onSelectBooking={(bokId) => {
            setActiveBookingId(bokId);
            setBookingReturnScreen('MY_BOOKINGS');
            navigateTo('BOOKING_DETAILS');
          }}
          onTrackShipment={(id) => {
            setActiveTrackingId(id);
            setTrackingReturnScreen('BOOKING_DETAILS');
            navigateTo('SHIPMENT_TRACKING');
          }}
          onBookShipment={handleStartNewRequirement}
        />
      )}

      {/* Screen 20: Booking Details */}
      {currentScreen === 'BOOKING_DETAILS' && (
        <BookingDetailsScreen
          bookingId={activeBookingId}
          onBack={() => navigateBack(bookingReturnScreen || 'MY_SHIPMENTS')}
          onTrackShipment={(id) => {
            setActiveTrackingId(id);
            setTrackingReturnScreen('BOOKING_DETAILS');
            navigateTo('SHIPMENT_TRACKING');
          }}
          onViewDocuments={(id) => {
            setActiveTrackingId(id);
            setDocumentsReturnScreen('BOOKING_DETAILS');
            navigateTo('SHIPMENT_DOCUMENTS');
          }}
          onViewPod={(id) => {
            setActiveTrackingId(id);
            setPodReturnScreen('BOOKING_DETAILS');
            navigateTo('PROOF_OF_DELIVERY');
          }}
          onViewRequirement={(reqId) => {
            setActiveRequirementId(reqId);
            navigateTo('REQUIREMENT_DETAILS');
          }}
          onContactSupport={() => navigateTo('HELP_SUPPORT')}
        />
      )}

      {/* Screen 21: Shipment Tracking */}
      {currentScreen === 'SHIPMENT_TRACKING' && (
        <ShipmentTrackingScreen
          trackingId={activeTrackingId || activeBookingId}
          onBack={() => navigateBack(trackingReturnScreen || 'CLIENT_DASHBOARD')}
          onViewDocuments={(id) => {
            setActiveTrackingId(id);
            setDocumentsReturnScreen('SHIPMENT_TRACKING');
            navigateTo('SHIPMENT_DOCUMENTS');
          }}
          onViewPod={(id) => {
            setActiveTrackingId(id);
            setPodReturnScreen('SHIPMENT_TRACKING');
            navigateTo('PROOF_OF_DELIVERY');
          }}
          onViewDetails={(id) => {
            setActiveBookingId(id);
            setBookingReturnScreen('SHIPMENT_TRACKING');
            navigateTo('BOOKING_DETAILS');
          }}
          onHelp={() => navigateTo('HELP_SUPPORT')}
        />
      )}

      {/* Screen 22: Shipment Documents */}
      {currentScreen === 'SHIPMENT_DOCUMENTS' && (
        <ShipmentDocumentsScreen
          shipmentId={activeTrackingId || activeBookingId}
          onBack={() => navigateBack(documentsReturnScreen || 'SHIPMENT_TRACKING')}
          onViewPod={(id) => {
            setActiveTrackingId(id);
            navigateTo('PROOF_OF_DELIVERY');
          }}
        />
      )}

      {/* Screen 23: Proof of Delivery (POD) */}
      {currentScreen === 'PROOF_OF_DELIVERY' && (
        <ProofOfDeliveryScreen
          shipmentId={activeTrackingId || activeBookingId}
          onBack={() => navigateBack(podReturnScreen || 'SHIPMENT_TRACKING')}
          onContactSupport={() => navigateTo('HELP_SUPPORT')}
        />
      )}

      {/* Screen 24: Saved Addresses */}
      {currentScreen === 'SAVED_ADDRESSES' && (
        <SavedAddressesScreen
          clientId={session?.userId || registeredClientId}
          onBack={() => setCurrentScreen('CLIENT_DASHBOARD')}
          onSelectAddress={(selectedAddr: SavedAddressItem) => {
            setRequirementDraft((prev) => ({
              ...prev,
              pickupAddress: `${selectedAddr.address}, ${selectedAddr.city}, PIN: ${selectedAddr.pincode}`,
              pickupCity: selectedAddr.city,
              pickupPincode: selectedAddr.pincode,
              pickupContactName: selectedAddr.contactPerson,
              pickupContactPhone: selectedAddr.phone.replace(/[^0-9]/g, '').slice(-10),
            }));
            setCurrentScreen('PICKUP_DELIVERY_DETAILS');
          }}
        />
      )}

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* PHASE 3: VENDOR REGISTRATION & VERIFICATION (SCREENS 1 TO 11)        */}
      {/* ─────────────────────────────────────────────────────────────────── */}

      {/* Screen 1: Vendor Registration */}
      {currentScreen === 'VENDOR_REGISTRATION' && (
        <VendorRegistrationScreen
          initialMobile={mobileNumber}
          onBack={() => handleVendorStepBack(1)}
          onNext={(data) => handleVendorStepNext(1, data)}
          onAlreadyRegistered={async () => {
            await vendorService.clearDraftForm();
            setCurrentScreen('LOGIN');
          }}
          isUpdateMode={vendorUpdateFlow.active}
          onlyIncompleteSteps={vendorUpdateFlow.onlyIncompleteSteps}
          incompleteStepsCount={vendorUpdateFlow.incompleteStepIndices.length}
          currentIncompleteStepNumber={
            vendorUpdateFlow.incompleteStepIndices.indexOf(1) + 1 || 1
          }
          onToggleViewAllSteps={() =>
            setVendorUpdateFlow((prev) => ({
              ...prev,
              onlyIncompleteSteps: !prev.onlyIncompleteSteps,
            }))
          }
        />
      )}

      {/* Screen 2: Business Information */}
      {currentScreen === 'VENDOR_BUSINESS_INFO' && (
        <VendorBusinessInfoScreen
          onBack={() => handleVendorStepBack(2)}
          onNext={(data) => handleVendorStepNext(2, data)}
          isUpdateMode={vendorUpdateFlow.active}
          onlyIncompleteSteps={vendorUpdateFlow.onlyIncompleteSteps}
          incompleteStepsCount={vendorUpdateFlow.incompleteStepIndices.length}
          currentIncompleteStepNumber={
            vendorUpdateFlow.incompleteStepIndices.indexOf(2) + 1 || 1
          }
          onToggleViewAllSteps={() =>
            setVendorUpdateFlow((prev) => ({
              ...prev,
              onlyIncompleteSteps: !prev.onlyIncompleteSteps,
            }))
          }
        />
      )}

      {/* Screen 3: Business Address and Contact Information */}
      {currentScreen === 'VENDOR_ADDRESS_CONTACT' && (
        <VendorAddressContactScreen
          onBack={() => handleVendorStepBack(3)}
          onNext={(data) => handleVendorStepNext(3, data)}
          isUpdateMode={vendorUpdateFlow.active}
          onlyIncompleteSteps={vendorUpdateFlow.onlyIncompleteSteps}
          incompleteStepsCount={vendorUpdateFlow.incompleteStepIndices.length}
          currentIncompleteStepNumber={
            vendorUpdateFlow.incompleteStepIndices.indexOf(3) + 1 || 1
          }
          onToggleViewAllSteps={() =>
            setVendorUpdateFlow((prev) => ({
              ...prev,
              onlyIncompleteSteps: !prev.onlyIncompleteSteps,
            }))
          }
        />
      )}

      {/* Screen 4: Operating Locations */}
      {currentScreen === 'VENDOR_OPERATING_LOCATIONS' && (
        <VendorOperatingLocationsScreen
          onBack={() => handleVendorStepBack(4)}
          onNext={(data) => handleVendorStepNext(4, data)}
          isUpdateMode={vendorUpdateFlow.active}
          onlyIncompleteSteps={vendorUpdateFlow.onlyIncompleteSteps}
          incompleteStepsCount={vendorUpdateFlow.incompleteStepIndices.length}
          currentIncompleteStepNumber={
            vendorUpdateFlow.incompleteStepIndices.indexOf(4) + 1 || 1
          }
          onToggleViewAllSteps={() =>
            setVendorUpdateFlow((prev) => ({
              ...prev,
              onlyIncompleteSteps: !prev.onlyIncompleteSteps,
            }))
          }
        />
      )}

      {/* Screen 5: Fleet Information */}
      {currentScreen === 'VENDOR_FLEET_INFO' && (
        <VendorFleetInfoScreen
          onBack={() => handleVendorStepBack(5)}
          onNext={(data) => handleVendorStepNext(5, data)}
          isUpdateMode={vendorUpdateFlow.active}
          onlyIncompleteSteps={vendorUpdateFlow.onlyIncompleteSteps}
          incompleteStepsCount={vendorUpdateFlow.incompleteStepIndices.length}
          currentIncompleteStepNumber={
            vendorUpdateFlow.incompleteStepIndices.indexOf(5) + 1 || 1
          }
          onToggleViewAllSteps={() =>
            setVendorUpdateFlow((prev) => ({
              ...prev,
              onlyIncompleteSteps: !prev.onlyIncompleteSteps,
            }))
          }
        />
      )}

      {/* Screen 6: Transport Services */}
      {currentScreen === 'VENDOR_TRANSPORT_SERVICES' && (
        <VendorTransportServicesScreen
          onBack={() => handleVendorStepBack(6)}
          onNext={(data) => handleVendorStepNext(6, data)}
          isUpdateMode={vendorUpdateFlow.active}
          onlyIncompleteSteps={vendorUpdateFlow.onlyIncompleteSteps}
          incompleteStepsCount={vendorUpdateFlow.incompleteStepIndices.length}
          currentIncompleteStepNumber={
            vendorUpdateFlow.incompleteStepIndices.indexOf(6) + 1 || 1
          }
          onToggleViewAllSteps={() =>
            setVendorUpdateFlow((prev) => ({
              ...prev,
              onlyIncompleteSteps: !prev.onlyIncompleteSteps,
            }))
          }
        />
      )}

      {/* Screen 7: Vendor Document Upload */}
      {currentScreen === 'VENDOR_DOC_UPLOAD' && (
        <VendorDocumentUploadScreen
          onBack={() => handleVendorStepBack(7)}
          onNext={(docs) => handleVendorStepNext(7, docs)}
          isUpdateMode={vendorUpdateFlow.active}
          onlyIncompleteSteps={vendorUpdateFlow.onlyIncompleteSteps}
          incompleteStepsCount={vendorUpdateFlow.incompleteStepIndices.length}
          currentIncompleteStepNumber={
            vendorUpdateFlow.incompleteStepIndices.indexOf(7) + 1 || 1
          }
          onToggleViewAllSteps={() =>
            setVendorUpdateFlow((prev) => ({
              ...prev,
              onlyIncompleteSteps: !prev.onlyIncompleteSteps,
            }))
          }
        />
      )}

      {/* Screen 8: Application Review */}
      {currentScreen === 'VENDOR_APPLICATION_REVIEW' && (
        <VendorApplicationReviewScreen
          initialMobile={mobileNumber || session?.mobile || ''}
          onBack={() => {
            if (vendorUpdateFlow.active) {
              setCurrentScreen('VENDOR_VERIFICATION_STATUS');
            } else {
              setCurrentScreen('VENDOR_DOC_UPLOAD');
            }
          }}
          onEditSection={(stepIdx) => {
            setVendorUpdateFlow((prev) => ({
              ...prev,
              active: true,
              onlyIncompleteSteps: false,
            }));
            setCurrentScreen(VENDOR_STEP_SCREEN_MAP[stepIdx] || 'VENDOR_REGISTRATION');
          }}
          onProceedToOtp={(data: { targetPhone: string; testCode?: string; formData: any }) => {
            const cleanTarget = (data.targetPhone || '').replace(/[^0-9]/g, '').slice(-10);
            setPendingRegistration({
              role: 'VENDOR',
              targetPhone: cleanTarget,
              vendorFormData: data.formData,
            });
            setMobileNumber(cleanTarget);
            setSelectedRole('VENDOR');
            setOtpPurpose('REGISTRATION');
            setTestOtpCode(data.testCode || '123456');
            setCurrentScreen('OTP');
          }}
          onSubmitSuccess={(result) => {
            setVendorUpdateFlow({
              active: false,
              onlyIncompleteSteps: false,
              incompleteStepIndices: [],
            });
            setRegisteredVendorId(result.vendorId);
            setVendorApplicationNumber(result.applicationNumber);
            setCurrentScreen('VENDOR_SUBMISSION_CONFIRM');
          }}
        />
      )}

      {/* Screen 9: Submission Confirmation */}
      {currentScreen === 'VENDOR_SUBMISSION_CONFIRM' && (
        <VendorSubmissionConfirmationScreen
          vendorId={effectiveVendorId}
          applicationNumber={vendorApplicationNumber}
          vendorName="Transport Enterprise"
          onTrackStatus={() => setCurrentScreen('VENDOR_VERIFICATION_STATUS')}
          onGoToDashboard={async () => {
            const vId = effectiveVendorId || vendorApplicationNumber;
            if (vId) {
              const statusRes = await vendorService.getVendorVerificationStatus(vId);
              if (statusRes.status === 'APPROVED') {
                const targetComp = statusRes.vendorName || 'Transport Enterprise';
                const newSession: AuthSessionData = {
                  userId: vId,
                  mobile: mobileNumber || session?.mobile || '',
                  role: 'VENDOR',
                  fullName: targetComp,
                  companyName: targetComp,
                  accountStatus: 'APPROVED',
                  token: 'auth-session-approved-' + Date.now(),
                  createdAt: new Date().toISOString(),
                };
                setSession(newSession);
                await authService.saveSession(newSession);
                setCurrentScreen('VENDOR_DASHBOARD');
                return;
              }
            }
            setCurrentScreen('VENDOR_VERIFICATION_STATUS');
          }}
          onBackToLogin={() => setCurrentScreen('LOGIN')}
        />
      )}

      {/* Screen 10: Verification Status */}
      {currentScreen === 'VENDOR_VERIFICATION_STATUS' && (
        <VendorVerificationStatusScreen
          vendorId={effectiveVendorId}
          mobile={mobileNumber || session?.mobile}
          vendorName="Transport Enterprise"
          onBack={() => setCurrentScreen('LOGIN')}
          onEnterDashboard={async () => {
            const vId = effectiveVendorId;
            const phone = mobileNumber || session?.mobile;
            if (!vId && !phone) {
              Alert.alert(
                'Verification Pending',
                'Your application is currently under compliance review. Access to the operational dashboard will be unlocked once approved by TRUCKS Admin.'
              );
              return;
            }
            const statusRes = await vendorService.getVendorVerificationStatus(vId, phone);
            if (statusRes.status !== 'APPROVED') {
              Alert.alert(
                'Verification Pending',
                'Your application is currently under compliance review. Access to the operational dashboard will be unlocked once approved by TRUCKS Admin.'
              );
              return;
            }
            const targetComp = statusRes.vendorName || 'Transport Enterprise';
            const targetVendorId = statusRes.vendorId || vId;
            const newSession: AuthSessionData = {
              userId: targetVendorId,
              mobile: mobileNumber || session?.mobile || '',
              role: 'VENDOR',
              fullName: targetComp,
              companyName: targetComp,
              accountStatus: 'APPROVED',
              token: 'auth-session-approved-' + Date.now(),
              createdAt: new Date().toISOString(),
            };
            setSession(newSession);
            await authService.saveSession(newSession);
            setCurrentScreen('VENDOR_DASHBOARD');
          }}
          onApprovedContinue={async (approvedData?: any) => {
            const vId = effectiveVendorId;
            const phone = mobileNumber || session?.mobile;
            if (!vId && !phone && !approvedData?.vendorId) {
              Alert.alert(
                'Verification Pending',
                'Your application is currently under compliance review. Access to the operational dashboard will be unlocked once approved by TRUCKS Admin.'
              );
              return;
            }
            const statusRes =
              approvedData?.status === 'APPROVED'
                ? approvedData
                : await vendorService.getVendorVerificationStatus(vId, phone);
            if (statusRes.status !== 'APPROVED') {
              Alert.alert(
                'Verification Pending',
                'Your application is currently under compliance review. Access to the operational dashboard will be unlocked once approved by TRUCKS Admin.'
              );
              return;
            }
            const targetComp = statusRes.vendorName || 'Transport Enterprise';
            const targetVendorId = statusRes.vendorId || vId;
            const newSession: AuthSessionData = {
              userId: targetVendorId,
              vendorId: targetVendorId,
              mobile: mobileNumber || session?.mobile || '',
              role: 'VENDOR',
              fullName: targetComp,
              companyName: targetComp,
              accountStatus: 'APPROVED',
              token: 'auth-session-approved-' + Date.now(),
              createdAt: new Date().toISOString(),
            };
            if (targetVendorId) setRegisteredVendorId(targetVendorId);
            setSession(newSession);
            await authService.saveSession(newSession);
            setCurrentScreen('VENDOR_DASHBOARD');
          }}
          onCorrectDocuments={() => setCurrentScreen('VENDOR_DOC_CORRECTION')}
          onCompleteRegistration={async () => {
            await startVendorUpdateWorkflow();
          }}
          onOpenSupport={() => setCurrentScreen('HELP_SUPPORT')}
        />
      )}

      {/* Screen 11: Document Status and Correction */}
      {currentScreen === 'VENDOR_DOC_CORRECTION' && (
        <VendorDocumentCorrectionScreen
          vendorId={effectiveVendorId}
          onBack={() => setCurrentScreen('VENDOR_VERIFICATION_STATUS')}
          onDone={() => setCurrentScreen('VENDOR_VERIFICATION_STATUS')}
        />
      )}

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* PHASE 3: VENDOR OPERATIONS (SCREENS 12 TO 28)                         */}
      {/* ─────────────────────────────────────────────────────────────────── */}

      {/* Screen 12: Vendor Dashboard */}
      {currentScreen === 'VENDOR_DASHBOARD' && (
        <VendorDashboardScreen
          session={session}
          onLogout={handleLogout}
          onBrowseRequirements={() => navigateTo('VENDOR_REQUIREMENTS')}
          onViewRequirementDetails={(reqId) => {
            setVendorReqReturnScreen('VENDOR_DASHBOARD');
            setActiveRequirementId(reqId);
            navigateTo('VENDOR_REQUIREMENT_DETAILS');
          }}
          onSubmitQuote={(req) => {
            setVendorQuoteReturnScreen('VENDOR_DASHBOARD');
            setActiveRequirementId(req.id);
            setSelectedVendorRequirement(req);
            navigateTo('VENDOR_SUBMIT_QUOTATION');
          }}
          onViewMyQuotations={() => navigateTo('VENDOR_MY_QUOTATIONS')}
          onViewAwardedBookings={() => navigateTo('VENDOR_AWARDED_BOOKINGS')}
          onViewFleet={() => navigateTo('VENDOR_FLEET_MANAGEMENT')}
          onViewDrivers={() => navigateTo('VENDOR_DRIVER_MANAGEMENT')}
          onViewTrips={() => navigateTo('VENDOR_TRIP_MANAGEMENT')}
          onViewTripDetails={(tripId) => {
            setActiveVendorTripId(tripId);
            navigateTo('VENDOR_TRIP_DETAILS');
          }}
          onViewTripDocuments={() => navigateTo('VENDOR_TRIP_MANAGEMENT')}
          onViewTripDocumentsForTrip={(tripId) => {
            setActiveVendorTripId(tripId);
            navigateTo('VENDOR_TRIP_DOCUMENTS');
          }}
          onViewVerificationStatus={() => navigateTo('VENDOR_VERIFICATION_STATUS')}
          onOpenNotifications={() => navigateTo('NOTIFICATIONS')}
          onOpenProfile={() => navigateTo('PROFILE')}
          onOpenSupport={() => navigateTo('HELP_SUPPORT')}
          onAssignFleet={() => navigateTo('VENDOR_AWARDED_BOOKINGS')}
          onSelectNavTab={(tab) => {
            if (tab === 'HOME') navigateTo('VENDOR_DASHBOARD', { resetStack: true });
            else if (tab === 'LOADS') navigateTo('VENDOR_REQUIREMENTS', { resetStack: true });
            else if (tab === 'TRIPS') navigateTo('VENDOR_TRIP_MANAGEMENT', { resetStack: true });
            else if (tab === 'FLEET') navigateTo('VENDOR_FLEET_MANAGEMENT', { resetStack: true });
            else if (tab === 'MORE') navigateTo('PROFILE', { resetStack: true });
          }}
        />
      )}

      {/* Screen 13: Available Transport Requirements */}
      {currentScreen === 'VENDOR_REQUIREMENTS' && (
        <VendorRequirementsScreen
          vendorId={effectiveVendorId}
          onBack={() => navigateBack('VENDOR_DASHBOARD')}
          onContinueRegistration={() => navigateTo('VENDOR_VERIFICATION_STATUS')}
          onSelectRequirement={(reqId) => {
            setVendorReqReturnScreen('VENDOR_REQUIREMENTS');
            setActiveRequirementId(reqId);
            navigateTo('VENDOR_REQUIREMENT_DETAILS');
          }}
          onSubmitQuote={(req) => {
            setVendorQuoteReturnScreen('VENDOR_REQUIREMENTS');
            setActiveRequirementId(req.id);
            setSelectedVendorRequirement(req);
            navigateTo('VENDOR_SUBMIT_QUOTATION');
          }}
          onSelectNavTab={(tab) => {
            if (tab === 'HOME') navigateTo('VENDOR_DASHBOARD', { resetStack: true });
            else if (tab === 'LOADS') navigateTo('VENDOR_REQUIREMENTS', { resetStack: true });
            else if (tab === 'TRIPS') navigateTo('VENDOR_TRIP_MANAGEMENT', { resetStack: true });
            else if (tab === 'FLEET') navigateTo('VENDOR_FLEET_MANAGEMENT', { resetStack: true });
            else if (tab === 'MORE') navigateTo('PROFILE', { resetStack: true });
          }}
        />
      )}

      {/* Screen 14: Requirement Details */}
      {currentScreen === 'VENDOR_REQUIREMENT_DETAILS' && (
        <VendorRequirementDetailsScreen
          requirementId={activeRequirementId}
          vendorId={effectiveVendorId}
          initialRequirement={selectedVendorRequirement}
          onBack={() => navigateBack(vendorReqReturnScreen || 'VENDOR_REQUIREMENTS')}
          onSubmitQuotation={(req) => {
            setVendorQuoteReturnScreen('VENDOR_REQUIREMENT_DETAILS');
            setSelectedVendorRequirement(req);
            navigateTo('VENDOR_SUBMIT_QUOTATION');
          }}
        />
      )}

      {/* Screen 15: Submit Quotation */}
      {currentScreen === 'VENDOR_SUBMIT_QUOTATION' && (
        <VendorSubmitQuotationScreen
          vendorId={effectiveVendorId}
          requirement={selectedVendorRequirement || { id: activeRequirementId }}
          onBack={() => navigateBack(vendorQuoteReturnScreen || 'VENDOR_REQUIREMENTS')}
          onSubmitSuccess={(data) => {
            setActiveQuotationResult(data);
            navigateTo('VENDOR_QUOTATION_CONFIRM');
          }}
        />
      )}

      {/* Screen 16: Quotation Submission Confirmation */}
      {currentScreen === 'VENDOR_QUOTATION_CONFIRM' && (
        <VendorQuotationConfirmationScreen
          quotationId={activeQuotationResult.quotationId}
          quotedRate={activeQuotationResult.quotedRate}
          transitDays={activeQuotationResult.transitDays}
          onViewMyQuotes={() => navigateTo('VENDOR_MY_QUOTATIONS', { resetStack: true })}
          onBackToBoard={() => navigateTo('VENDOR_REQUIREMENTS', { resetStack: true })}
        />
      )}

      {/* Screen 17: My Quotations */}
      {currentScreen === 'VENDOR_MY_QUOTATIONS' && (
        <VendorQuotationsListScreen
          vendorId={effectiveVendorId}
          onBack={() => navigateBack('VENDOR_DASHBOARD')}
          onSelectQuotation={(quote) => {
            setSelectedVendorQuotation(quote);
            navigateTo('VENDOR_QUOTATION_DETAILS');
          }}
        />
      )}

      {/* Screen 18: Quotation Details */}
      {currentScreen === 'VENDOR_QUOTATION_DETAILS' && (
        <VendorQuotationDetailsScreen
          quotation={selectedVendorQuotation}
          onBack={() => navigateBack('VENDOR_MY_QUOTATIONS')}
          onNavigateToBooking={() => navigateTo('VENDOR_AWARDED_BOOKINGS')}
        />
      )}

      {/* Screen 19: Awarded Bookings */}
      {currentScreen === 'VENDOR_AWARDED_BOOKINGS' && (
        <VendorAwardedBookingsScreen
          vendorId={effectiveVendorId}
          onBack={() => navigateBack('VENDOR_DASHBOARD')}
          onSelectBooking={(bookingId) => {
            setActiveBookingId(bookingId);
            navigateTo('VENDOR_BOOKING_DETAILS');
          }}
          onAssignFleet={(booking) => {
            setSelectedVendorBooking(booking);
            setActiveBookingId(booking.id);
            navigateTo('VENDOR_ASSIGN_VEHICLE');
          }}
          onViewTrip={(tripId) => {
            setActiveVendorTripId(tripId);
            navigateTo('VENDOR_TRIP_DETAILS');
          }}
        />
      )}

      {/* Screen 20: Booking Details */}
      {currentScreen === 'VENDOR_BOOKING_DETAILS' && (
        <VendorBookingDetailsScreen
          bookingId={activeBookingId}
          onBack={() => navigateBack('VENDOR_AWARDED_BOOKINGS')}
          onAssignFleet={(booking) => {
            setSelectedVendorBooking(booking);
            navigateTo('VENDOR_ASSIGN_VEHICLE');
          }}
          onViewTrip={(tripId) => {
            setActiveVendorTripId(tripId);
            navigateTo('VENDOR_TRIP_DETAILS');
          }}
        />
      )}

      {/* Screen 21: Fleet and Vehicle Management */}
      {currentScreen === 'VENDOR_FLEET_MANAGEMENT' && (
        <VendorFleetManagementScreen
          vendorId={effectiveVendorId}
          onBack={() => navigateBack('VENDOR_DASHBOARD')}
          onSelectNavTab={(tab) => {
            if (tab === 'HOME') navigateTo('VENDOR_DASHBOARD', { resetStack: true });
            else if (tab === 'LOADS') navigateTo('VENDOR_REQUIREMENTS', { resetStack: true });
            else if (tab === 'TRIPS') navigateTo('VENDOR_TRIP_MANAGEMENT', { resetStack: true });
            else if (tab === 'FLEET') navigateTo('VENDOR_FLEET_MANAGEMENT', { resetStack: true });
            else if (tab === 'MORE') navigateTo('PROFILE', { resetStack: true });
          }}
        />
      )}

      {/* Screen 22: Driver Management */}
      {currentScreen === 'VENDOR_DRIVER_MANAGEMENT' && (
        <VendorDriverManagementScreen
          vendorId={effectiveVendorId}
          onBack={() => navigateBack('VENDOR_DASHBOARD')}
          onSelectNavTab={(tab) => {
            if (tab === 'HOME') navigateTo('VENDOR_DASHBOARD', { resetStack: true });
            else if (tab === 'LOADS') navigateTo('VENDOR_REQUIREMENTS', { resetStack: true });
            else if (tab === 'TRIPS') navigateTo('VENDOR_TRIP_MANAGEMENT', { resetStack: true });
            else if (tab === 'FLEET') navigateTo('VENDOR_FLEET_MANAGEMENT', { resetStack: true });
            else if (tab === 'MORE') navigateTo('PROFILE', { resetStack: true });
          }}
        />
      )}

      {/* Screen 23: Assign Vehicle */}
      {currentScreen === 'VENDOR_ASSIGN_VEHICLE' && (
        <VendorAssignVehicleScreen
          vendorId={effectiveVendorId}
          booking={selectedVendorBooking || { id: activeBookingId }}
          onBack={() => navigateBack('VENDOR_BOOKING_DETAILS')}
          onSelectVehicle={(veh) => {
            setSelectedAssignVehicle(veh);
            navigateTo('VENDOR_ASSIGN_DRIVER');
          }}
        />
      )}

      {/* Screen 24: Assign Driver */}
      {currentScreen === 'VENDOR_ASSIGN_DRIVER' && (
        <VendorAssignDriverScreen
          vendorId={effectiveVendorId}
          booking={selectedVendorBooking || { id: activeBookingId }}
          selectedVehicle={selectedAssignVehicle}
          onBack={() => navigateBack('VENDOR_ASSIGN_VEHICLE')}
          onSelectDriver={(drv) => {
            setSelectedAssignDriver(drv);
            navigateTo('VENDOR_ASSIGNMENT_CONFIRM');
          }}
        />
      )}

      {/* Screen 25: Assignment Confirmation */}
      {currentScreen === 'VENDOR_ASSIGNMENT_CONFIRM' && (
        <VendorAssignmentConfirmationScreen
          vendorId={effectiveVendorId}
          booking={selectedVendorBooking || { id: activeBookingId }}
          vehicle={selectedAssignVehicle}
          driver={selectedAssignDriver}
          onBack={() => navigateBack('VENDOR_ASSIGN_DRIVER')}
          onConfirmed={(tripId) => {
            setActiveVendorTripId(tripId);
            navigateTo('VENDOR_TRIP_DETAILS');
          }}
        />
      )}

      {/* Screen 26: Trip Management */}
      {currentScreen === 'VENDOR_TRIP_MANAGEMENT' && (
        <VendorTripManagementScreen
          vendorId={effectiveVendorId}
          onBack={() => navigateBack('VENDOR_DASHBOARD')}
          onSelectTrip={(tripId) => {
            setActiveVendorTripId(tripId);
            navigateTo('VENDOR_TRIP_DETAILS');
          }}
          onSelectNavTab={(tab) => {
            if (tab === 'HOME') navigateTo('VENDOR_DASHBOARD', { resetStack: true });
            else if (tab === 'LOADS') navigateTo('VENDOR_REQUIREMENTS', { resetStack: true });
            else if (tab === 'TRIPS') navigateTo('VENDOR_TRIP_MANAGEMENT', { resetStack: true });
            else if (tab === 'FLEET') navigateTo('VENDOR_FLEET_MANAGEMENT', { resetStack: true });
            else if (tab === 'MORE') navigateTo('PROFILE', { resetStack: true });
          }}
        />
      )}

      {/* Screen 27: Trip Details */}
      {currentScreen === 'VENDOR_TRIP_DETAILS' && (
        <VendorTripDetailsScreen
          tripId={activeVendorTripId}
          onBack={() => navigateBack('VENDOR_TRIP_MANAGEMENT')}
          onViewDocuments={(tripId) => {
            setActiveVendorTripId(tripId);
            navigateTo('VENDOR_TRIP_DOCUMENTS');
          }}
        />
      )}

      {/* Screen 28: Trip Documents and Proof of Delivery (POD) */}
      {currentScreen === 'VENDOR_TRIP_DOCUMENTS' && (
        <VendorTripDocumentsScreen
          tripId={activeVendorTripId}
          onBack={() => navigateBack('VENDOR_TRIP_DETAILS')}
        />
      )}

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* PHASE 3: 8 UNIFIED VENDOR MOBILE HUBS                                */}
      {/* ─────────────────────────────────────────────────────────────────── */}

      {/* Hub 1: Stepped Carrier Registration & KYC */}
      {currentScreen === 'VENDOR_HUB_REGISTRATION' && (
        <VendorRegistrationHubScreen
          initialMobile={mobileNumber}
          onBackToLogin={async () => {
            await vendorService.clearDraftForm();
            setCurrentScreen('LOGIN');
          }}
          onProceedToOtp={(data) => {
            const cleanTarget = (data.targetPhone || '').replace(/[^0-9]/g, '').slice(-10);
            setPendingRegistration({
              role: 'VENDOR',
              targetPhone: cleanTarget,
              vendorFormData: data.formData,
            });
            setMobileNumber(cleanTarget);
            setSelectedRole('VENDOR');
            setOtpPurpose('REGISTRATION');
            setTestOtpCode(data.testCode || '123456');
            setCurrentScreen('OTP');
          }}
          onSubmitSuccess={(result) => {
            setRegisteredVendorId(result.vendorId);
            setVendorApplicationNumber(result.applicationNumber);
            setCurrentScreen('VENDOR_SUBMISSION_CONFIRM');
          }}
          onViewVerificationStatus={() => setCurrentScreen('VENDOR_HUB_COMPLIANCE')}
        />
      )}

      {/* Hub 2: Compliance & Document Remediation Center */}
      {currentScreen === 'VENDOR_HUB_COMPLIANCE' && (
        <VendorComplianceHubScreen
          vendorId={effectiveVendorId}
          mobile={mobileNumber || session?.mobile}
          vendorName="Transport Enterprise"
          onBackToLogin={() => setCurrentScreen('LOGIN')}
          onEnterDashboard={() => setCurrentScreen('VENDOR_DASHBOARD')}
          onOpenSupport={() => setCurrentScreen('HELP_SUPPORT')}
        />
      )}

      {/* Hub 4: Available Loads Sourcing & Instant Reverse Bidding */}
      {currentScreen === 'VENDOR_HUB_LOADS' && (
        <VendorLoadsHubScreen
          vendorId={effectiveVendorId}
          onBackToDashboard={() => setCurrentScreen('VENDOR_DASHBOARD')}
          onViewMyQuotations={() => setCurrentScreen('VENDOR_HUB_QUOTATIONS')}
          onSubmitQuotation={(req) => {
            setVendorQuoteReturnScreen('VENDOR_HUB_LOADS');
            setSelectedVendorRequirement(req);
            setCurrentScreen('VENDOR_SUBMIT_QUOTATION');
          }}
          onSelectNavTab={(tab) => {
            if (tab === 'HOME') setCurrentScreen('VENDOR_DASHBOARD');
            else if (tab === 'LOADS') setCurrentScreen('VENDOR_HUB_LOADS');
            else if (tab === 'TRIPS') setCurrentScreen('VENDOR_HUB_TRIPS');
            else if (tab === 'FLEET') setCurrentScreen('VENDOR_HUB_ASSETS');
            else if (tab === 'MORE') setCurrentScreen('PROFILE');
          }}
        />
      )}

      {/* Hub 5: Bid Ledger & Quotations Workbench */}
      {currentScreen === 'VENDOR_HUB_QUOTATIONS' && (
        <VendorQuotationsHubScreen
          vendorId={effectiveVendorId}
          onBackToDashboard={() => setCurrentScreen('VENDOR_DASHBOARD')}
          onNavigateToBookingPlacement={(booking) => {
            setSelectedVendorBooking(booking);
            setCurrentScreen('VENDOR_HUB_BOOKINGS');
          }}
          onSelectNavTab={(tab) => {
            if (tab === 'HOME') setCurrentScreen('VENDOR_DASHBOARD');
            else if (tab === 'LOADS') setCurrentScreen('VENDOR_HUB_LOADS');
            else if (tab === 'TRIPS') setCurrentScreen('VENDOR_HUB_TRIPS');
            else if (tab === 'FLEET') setCurrentScreen('VENDOR_HUB_ASSETS');
            else if (tab === 'MORE') setCurrentScreen('PROFILE');
          }}
        />
      )}

      {/* Hub 6: Bookings & Fleet Placement Center */}
      {currentScreen === 'VENDOR_HUB_BOOKINGS' && (
        <VendorBookingsHubScreen
          vendorId={effectiveVendorId}
          onBackToDashboard={() => setCurrentScreen('VENDOR_DASHBOARD')}
          onViewTrip={(tripId) => {
            setActiveVendorTripId(tripId);
            setCurrentScreen('VENDOR_HUB_TRIPS');
          }}
          onSelectNavTab={(tab) => {
            if (tab === 'HOME') setCurrentScreen('VENDOR_DASHBOARD');
            else if (tab === 'LOADS') setCurrentScreen('VENDOR_HUB_LOADS');
            else if (tab === 'TRIPS') setCurrentScreen('VENDOR_HUB_TRIPS');
            else if (tab === 'FLEET') setCurrentScreen('VENDOR_HUB_ASSETS');
            else if (tab === 'MORE') setCurrentScreen('PROFILE');
          }}
        />
      )}

      {/* Hub 7: Fleet & Driver Asset Registry */}
      {currentScreen === 'VENDOR_HUB_ASSETS' && (
        <VendorAssetHubScreen
          vendorId={effectiveVendorId}
          onBackToDashboard={() => setCurrentScreen('VENDOR_DASHBOARD')}
          onSelectNavTab={(tab) => {
            if (tab === 'HOME') setCurrentScreen('VENDOR_DASHBOARD');
            else if (tab === 'LOADS') setCurrentScreen('VENDOR_HUB_LOADS');
            else if (tab === 'TRIPS') setCurrentScreen('VENDOR_HUB_TRIPS');
            else if (tab === 'FLEET') setCurrentScreen('VENDOR_HUB_ASSETS');
            else if (tab === 'MORE') setCurrentScreen('PROFILE');
          }}
        />
      )}

      {/* Hub 8: In-Transit Operations & Trip Vault */}
      {currentScreen === 'VENDOR_HUB_TRIPS' && (
        <VendorTripsHubScreen
          vendorId={effectiveVendorId}
          initialTripId={activeVendorTripId}
          onBackToDashboard={() => setCurrentScreen('VENDOR_DASHBOARD')}
          onSelectNavTab={(tab) => {
            if (tab === 'HOME') setCurrentScreen('VENDOR_DASHBOARD');
            else if (tab === 'LOADS') setCurrentScreen('VENDOR_HUB_LOADS');
            else if (tab === 'TRIPS') setCurrentScreen('VENDOR_HUB_TRIPS');
            else if (tab === 'FLEET') setCurrentScreen('VENDOR_HUB_ASSETS');
            else if (tab === 'MORE') setCurrentScreen('PROFILE');
          }}
        />
      )}

      {/* ========================================================================= */}
      {/* DRIVER REGISTRATION & VERIFICATION (Screens 1 to 9) */}
      {/* ========================================================================= */}

      {/* Single-Screen Driver Registration */}
      {currentScreen === 'DRIVER_REGISTRATION' && (
        <DriverRegistrationScreen
          initialMobile={mobileNumber}
          onBack={async () => {
            await driverService.clearDraftForm();
            setCurrentScreen('LOGIN');
          }}
          onProceedToOtp={(data) => {
            setPendingRegistration({
              role: 'DRIVER',
              targetPhone: data.targetPhone,
              driverSubmissionData: data.submissionData,
            });
            setMobileNumber(data.targetPhone);
            setSelectedRole('DRIVER');
            setOtpPurpose('REGISTRATION');
            setTestOtpCode(data.testCode || '12345');
            setCurrentScreen('OTP');
          }}
          onSubmitSuccess={(data) => {
            setRegisteredDriverId(data.driverId);
            setDriverApplicationNumber(data.applicationNumber);
            setCurrentScreen('DRIVER_SUBMISSION_CONFIRM');
          }}
          onCheckStatus={() => setCurrentScreen('DRIVER_VERIFICATION_STATUS')}
        />
      )}

      {/* Legacy Multi-step Screens redirect to Single-Screen Driver Registration */}
      {(currentScreen === 'DRIVER_PERSONAL_INFO' ||
        currentScreen === 'DRIVER_LICENCE_DETAILS' ||
        currentScreen === 'DRIVER_VEHICLE_ASSOCIATION' ||
        currentScreen === 'DRIVER_DOC_UPLOAD' ||
        currentScreen === 'DRIVER_APPLICATION_REVIEW') && (
          <DriverRegistrationScreen
            initialMobile={mobileNumber}
            onBack={async () => {
              await driverService.clearDraftForm();
              setCurrentScreen('LOGIN');
            }}
            onSubmitSuccess={(data) => {
              setRegisteredDriverId(data.driverId);
              setDriverApplicationNumber(data.applicationNumber);
              setCurrentScreen('DRIVER_SUBMISSION_CONFIRM');
            }}
            onCheckStatus={() => setCurrentScreen('DRIVER_VERIFICATION_STATUS')}
          />
        )}

      {/* Screen 7: Submission Confirmation */}
      {currentScreen === 'DRIVER_SUBMISSION_CONFIRM' && (
        <DriverSubmissionConfirmationScreen
          applicationNumber={driverApplicationNumber}
          onCheckStatus={() => setCurrentScreen('DRIVER_VERIFICATION_STATUS')}
          onGoHome={() => setCurrentScreen('DRIVER_VERIFICATION_STATUS')}
          onGoToDashboard={async () => {
            const dId = effectiveDriverId;
            const phone = mobileNumber || session?.mobile;
            let driverName = 'Commercial Driver';
            if (dId || phone) {
              const dProfile = await driverService.getDriverProfile(dId, phone);
              if (dProfile && dProfile.status === 'APPROVED') {
                driverName = dProfile.fullName || dProfile.name || 'Commercial Driver';
                const newSession: AuthSessionData = {
                  userId: dId || 'driver-user',
                  mobile: phone || '',
                  role: 'DRIVER',
                  fullName: driverName,
                  token: 'auth-session-approved-' + Date.now(),
                  createdAt: new Date().toISOString(),
                };
                setSession(newSession);
                await authService.saveSession(newSession);
                setWelcomeData({
                  companyName: driverName,
                  userName: driverName,
                  accountCode: dProfile.licenceNumber || dId || 'DRV-APPROVED',
                });
                setCurrentScreen('WELCOME_TO_NECL');
                return;
              }
            }
            setCurrentScreen('DRIVER_DASHBOARD');
          }}
          onBackToLogin={() => setCurrentScreen('LOGIN')}
        />
      )}

      {/* Screen 8: Verification Status */}
      {currentScreen === 'DRIVER_VERIFICATION_STATUS' && (
        <DriverVerificationStatusScreen
          initialMobile={mobileNumber}
          driverId={effectiveDriverId}
          onBack={() => setCurrentScreen('LOGIN')}
          onGoToDashboard={async () => {
            const dId = effectiveDriverId;
            const phone = mobileNumber || session?.mobile;
            let driverName = 'Commercial Driver';
            if (dId || phone) {
              const dProfile = await driverService.getDriverProfile(dId, phone);
              if (dProfile && dProfile.status === 'APPROVED') {
                driverName = dProfile.fullName || dProfile.name || 'Commercial Driver';
                const newSession: AuthSessionData = {
                  userId: dId || 'driver-user',
                  mobile: phone || '',
                  role: 'DRIVER',
                  fullName: driverName,
                  token: 'auth-session-approved-' + Date.now(),
                  createdAt: new Date().toISOString(),
                };
                setSession(newSession);
                await authService.saveSession(newSession);
                setWelcomeData({
                  companyName: driverName,
                  userName: driverName,
                  accountCode: dProfile.licenceNumber || dId || 'DRV-APPROVED',
                });
                setCurrentScreen('WELCOME_TO_NECL');
                return;
              }
            }
            setCurrentScreen('DRIVER_DASHBOARD');
          }}
          onGoToCorrection={() => setCurrentScreen('DRIVER_DOC_CORRECTION')}
          onCompleteRegistration={async () => {
            setIsResumingRegistration(true);
            await driverService.loadAuthenticatedDriverRegistration(effectiveDriverId, mobileNumber);
            setCurrentScreen('DRIVER_REGISTRATION');
          }}
          onContactSupport={() => setCurrentScreen('HELP_SUPPORT')}
        />
      )}

      {/* Screen 9: Document Status and Correction */}
      {currentScreen === 'DRIVER_DOC_CORRECTION' && (
        <DriverDocumentCorrectionScreen
          initialMobile={mobileNumber}
          driverId={effectiveDriverId}
          onBack={() => setCurrentScreen('DRIVER_VERIFICATION_STATUS')}
          onCorrectionSubmitted={() => setCurrentScreen('DRIVER_VERIFICATION_STATUS')}
        />
      )}

      {/* ========================================================================= */}
      {/* DRIVER OPERATIONS (Screens 10 to 20) */}
      {/* ========================================================================= */}

      {/* Screen 10: Driver Dashboard */}
      {currentScreen === 'DRIVER_DASHBOARD' && (
        <DriverDashboardScreen
          initialMobile={mobileNumber}
          driverId={effectiveDriverId}
          onNavigateTrips={() => navigateTo('DRIVER_ASSIGNED_TRIPS')}
          onNavigateTripDetails={(tripId) => {
            setActiveDriverTripId(tripId);
            navigateTo('DRIVER_TRIP_DETAILS');
          }}
          onNavigateTripProgress={(tripId) => {
            setActiveDriverTripId(tripId);
            navigateTo('DRIVER_TRIP_PROGRESS');
          }}
          onNavigatePickupConfirm={(tripId) => {
            setActiveDriverTripId(tripId);
            navigateTo('DRIVER_PICKUP_CONFIRM');
          }}
          onNavigateDeliveryConfirm={(tripId) => {
            setActiveDriverTripId(tripId);
            navigateTo('DRIVER_DELIVERY_CONFIRM');
          }}
          onNavigatePodUpload={(tripId) => {
            setActiveDriverTripId(tripId);
            navigateTo('DRIVER_POD_UPLOAD');
          }}
          onNavigateTripHistory={() => navigateTo('DRIVER_TRIP_HISTORY')}
          onNavigateDocuments={() => navigateTo('DRIVER_DOCUMENTS')}
          onNavigateNotifications={() => navigateTo('NOTIFICATIONS')}
          onNavigateProfile={() => navigateTo('PROFILE')}
          onNavigateSettings={() => navigateTo('SETTINGS')}
          onNavigateHelpSupport={() => navigateTo('HELP_SUPPORT')}
          onLogout={handleLogout}
        />
      )}

      {/* Screen 11: Assigned Trips */}
      {currentScreen === 'DRIVER_ASSIGNED_TRIPS' && (
        <DriverAssignedTripsScreen
          driverId={effectiveDriverId}
          initialMobile={mobileNumber}
          onBack={() => navigateBack('DRIVER_DASHBOARD')}
          onSelectTrip={(tripId) => {
            setActiveDriverTripId(tripId);
            navigateTo('DRIVER_TRIP_DETAILS');
          }}
        />
      )}

      {/* Screen 12: Trip Details */}
      {currentScreen === 'DRIVER_TRIP_DETAILS' && (
        <DriverTripDetailsScreen
          tripId={activeDriverTripId}
          onBack={() => navigateBack('DRIVER_ASSIGNED_TRIPS')}
          onNavigateProgress={(tripId) => {
            setActiveDriverTripId(tripId);
            navigateTo('DRIVER_TRIP_PROGRESS');
          }}
          onNavigatePickupConfirm={(tripId) => {
            setActiveDriverTripId(tripId);
            navigateTo('DRIVER_PICKUP_CONFIRM');
          }}
          onNavigateDeliveryConfirm={(tripId) => {
            setActiveDriverTripId(tripId);
            navigateTo('DRIVER_DELIVERY_CONFIRM');
          }}
          onNavigatePodUpload={(tripId) => {
            setActiveDriverTripId(tripId);
            navigateTo('DRIVER_POD_UPLOAD');
          }}
        />
      )}

      {/* Screen 13: Pickup Confirmation */}
      {currentScreen === 'DRIVER_PICKUP_CONFIRM' && (
        <DriverPickupConfirmationScreen
          tripId={activeDriverTripId}
          onBack={() => navigateBack('DRIVER_TRIP_DETAILS')}
          onPickupConfirmed={(tripId) => {
            setActiveDriverTripId(tripId);
            navigateTo('DRIVER_TRIP_PROGRESS');
          }}
        />
      )}

      {/* Screen 14 & 15: Trip Progress & Navigation */}
      {currentScreen === 'DRIVER_TRIP_PROGRESS' && (
        <DriverTripProgressScreen
          tripId={activeDriverTripId}
          onBack={() => navigateBack('DRIVER_TRIP_DETAILS')}
          onNavigateDeliveryConfirm={(tripId) => {
            setActiveDriverTripId(tripId);
            navigateTo('DRIVER_DELIVERY_CONFIRM');
          }}
          onNavigatePodUpload={(tripId) => {
            setActiveDriverTripId(tripId);
            navigateTo('DRIVER_POD_UPLOAD');
          }}
        />
      )}

      {/* Screen 16: Delivery Confirmation */}
      {currentScreen === 'DRIVER_DELIVERY_CONFIRM' && (
        <DriverDeliveryConfirmationScreen
          tripId={activeDriverTripId}
          onBack={() => navigateBack('DRIVER_TRIP_PROGRESS')}
          onDeliveryConfirmed={(tripId) => {
            setActiveDriverTripId(tripId);
            navigateTo('DRIVER_POD_UPLOAD');
          }}
        />
      )}

      {/* Screen 17: Proof of Delivery (POD) Upload */}
      {currentScreen === 'DRIVER_POD_UPLOAD' && (
        <DriverPodUploadScreen
          tripId={activeDriverTripId}
          onBack={() => navigateBack('DRIVER_TRIP_DETAILS')}
          onTripCompleted={(tripId) => {
            setActiveDriverTripId(tripId);
            navigateTo('DRIVER_TRIP_COMPLETION');
          }}
        />
      )}

      {/* Screen 18: Trip Completion */}
      {currentScreen === 'DRIVER_TRIP_COMPLETION' && (
        <DriverTripCompletionScreen
          tripId={activeDriverTripId}
          onGoToDashboard={() => navigateTo('DRIVER_DASHBOARD', { resetStack: true })}
          onGoToTripHistory={() => navigateTo('DRIVER_TRIP_HISTORY')}
        />
      )}

      {/* Screen 19: Trip History */}
      {currentScreen === 'DRIVER_TRIP_HISTORY' && (
        <DriverTripHistoryScreen
          driverId={effectiveDriverId}
          initialMobile={mobileNumber}
          onBack={() => navigateBack('DRIVER_DASHBOARD')}
          onSelectTrip={(tripId) => {
            setActiveDriverTripId(tripId);
            navigateTo('DRIVER_TRIP_DETAILS');
          }}
        />
      )}

      {/* Screen 20: Driver Documents */}
      {currentScreen === 'DRIVER_DOCUMENTS' && (
        <DriverDocumentsScreen
          initialMobile={mobileNumber}
          driverId={effectiveDriverId}
          onBack={() => navigateBack('DRIVER_DASHBOARD')}
          onNavigateCorrection={() => navigateTo('DRIVER_DOC_CORRECTION')}
        />
      )}

      {/* Fallback Legacy Vendor & Driver Onboarding */}
      {currentScreen === 'VENDOR_ONBOARDING' && (
        <VendorRegistrationScreen
          initialMobile={mobileNumber}
          onBack={() => setCurrentScreen('LOGIN')}
          onNext={(data) => {
            vendorService.saveDraftForm(data);
            setCurrentScreen('VENDOR_BUSINESS_INFO');
          }}
          onAlreadyRegistered={() => setCurrentScreen('LOGIN')}
        />
      )}

      {currentScreen === 'DRIVER_ONBOARDING' && (
        <DriverOnboardingScreen
          initialMobile={mobileNumber}
          onBack={() => setCurrentScreen('LOGIN')}
          onCompleted={() => setCurrentScreen('REGISTRATION_STATUS')}
        />
      )}

      {/* ── Four-Button Client Bottom Navigation Bar (Home | Requirements | Shipments | Profile) ── */}
      {selectedRole === 'CLIENT' &&
        (currentScreen === 'CLIENT_DASHBOARD' ||
          currentScreen === 'MY_SHIPMENTS' ||
          currentScreen === 'MY_REQUIREMENTS' ||
          currentScreen === 'QUOTATIONS_LIST' ||
          currentScreen === 'MY_BOOKINGS' ||
          currentScreen === 'PROFILE') && (
          <ClientBottomNavBar
            activeTab={
              currentScreen === 'MY_REQUIREMENTS'
                ? 'REQUIREMENTS'
                : currentScreen === 'MY_SHIPMENTS' || currentScreen === 'MY_BOOKINGS'
                  ? 'SHIPMENTS'
                  : currentScreen === 'PROFILE'
                    ? 'PROFILE'
                    : 'HOME'
            }
            onSelectTab={(tab: ClientNavTab | string) => {
              if (tab === 'HOME') navigateTo('CLIENT_DASHBOARD', { resetStack: true });
              else if (tab === 'REQUIREMENTS') navigateTo('MY_REQUIREMENTS', { resetStack: true });
              else if (tab === 'SHIPMENT' || tab === 'SHIPMENTS' || tab === 'BOOKINGS')
                navigateTo('MY_SHIPMENTS', { resetStack: true });
              else if (tab === 'QUOTATIONS') navigateTo('QUOTATIONS_LIST', { resetStack: true });
              else if (tab === 'PROFILE') navigateTo('PROFILE', { resetStack: true });
            }}
          />
        )}

      {/* Driver App Bottom Navigation Bar */}
      {selectedRole === 'DRIVER' &&
        (currentScreen === 'DRIVER_DASHBOARD' ||
          currentScreen === 'DRIVER_ASSIGNED_TRIPS' ||
          currentScreen === 'DRIVER_TRIP_HISTORY' ||
          currentScreen === 'DRIVER_DOCUMENTS' ||
          currentScreen === 'DRIVER_VERIFICATION_STATUS' ||
          currentScreen === 'PROFILE') && (
          <DriverBottomNavBar
            activeTab={
              currentScreen === 'DRIVER_ASSIGNED_TRIPS'
                ? 'TRIPS'
                : currentScreen === 'DRIVER_TRIP_HISTORY'
                  ? 'HISTORY'
                  : currentScreen === 'DRIVER_DOCUMENTS' || currentScreen === 'DRIVER_VERIFICATION_STATUS'
                    ? 'VERIFICATION'
                    : currentScreen === 'PROFILE'
                      ? 'PROFILE'
                      : 'HOME'
            }
            onSelectTab={(tab: DriverNavTab) => {
              if (tab === 'HOME') navigateTo('DRIVER_DASHBOARD', { resetStack: true });
              else if (tab === 'TRIPS') navigateTo('DRIVER_ASSIGNED_TRIPS', { resetStack: true });
              else if (tab === 'HISTORY') navigateTo('DRIVER_TRIP_HISTORY', { resetStack: true });
              else if (tab === 'VERIFICATION') navigateTo('DRIVER_DOCUMENTS', { resetStack: true });
              else if (tab === 'PROFILE') navigateTo('PROFILE', { resetStack: true });
            }}
          />
        )}

      {/* Vendor App Bottom Navigation Bar */}
      {selectedRole === 'VENDOR' &&
        (currentScreen === 'VENDOR_DASHBOARD' ||
          currentScreen === 'VENDOR_REQUIREMENTS' ||
          currentScreen === 'VENDOR_MY_QUOTATIONS' ||
          currentScreen === 'VENDOR_AWARDED_BOOKINGS' ||
          currentScreen === 'PROFILE') && (
          <VendorBottomNavBar
            activeTab={
              currentScreen === 'VENDOR_REQUIREMENTS'
                ? 'LOADS'
                : currentScreen === 'VENDOR_MY_QUOTATIONS'
                  ? 'QUOTATIONS'
                  : currentScreen === 'VENDOR_AWARDED_BOOKINGS'
                    ? 'BOOKINGS'
                    : currentScreen === 'PROFILE'
                      ? 'MORE'
                      : 'HOME'
            }
            onSelectTab={(tab: VendorNavTab) => {
              if (tab === 'HOME') navigateTo('VENDOR_DASHBOARD', { resetStack: true });
              else if (tab === 'LOADS') navigateTo('VENDOR_REQUIREMENTS', { resetStack: true });
              else if (tab === 'QUOTATIONS') navigateTo('VENDOR_MY_QUOTATIONS', { resetStack: true });
              else if (tab === 'BOOKINGS') navigateTo('VENDOR_AWARDED_BOOKINGS', { resetStack: true });
              else if (tab === 'MORE') navigateTo('PROFILE', { resetStack: true });
            }}
          />
        )}
      </View>
    </MobileErrorBoundary>
  );
}

const styles = StyleSheet.create({
  rootContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  resumingBanner: {
    backgroundColor: '#FEF3C7',
    borderBottomWidth: 1,
    borderBottomColor: '#FDE68A',
    paddingHorizontal: 16,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 99,
  },
  resumingBannerText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#92400E',
    flex: 1,
    lineHeight: 16,
  },
});
