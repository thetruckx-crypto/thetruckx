import React from 'react';
import { Check, AlertCircle } from 'lucide-react';

export interface RegistrationStageTrackerProps {
  entityType: 'CLIENT' | 'VENDOR' | 'DRIVER';
  status?: string | null;
  hasFullDetails?: boolean;
  docsSubmitted?: boolean;
  docsVerified?: boolean;
  onStepClick?: (stepKey: 'overview' | 'documents') => void;
}

type StepState = 'done' | 'active' | 'pending' | 'rejected';

export const RegistrationStageTracker: React.FC<RegistrationStageTrackerProps> = ({
  entityType,
  status,
  hasFullDetails = true,
  docsSubmitted = false,
  docsVerified = false,
  onStepClick,
}) => {
  const st = (status || 'PENDING').toUpperCase();
  const isCompleted = st === 'APPROVED' || st === 'ACTIVE' || st === 'VERIFIED';
  const isRejected = st === 'REJECTED';
  const isCorrections = st === 'CORRECTIONS_REQUESTED' || st === 'UPDATE_REQUIRED';

  const docsLabel =
    entityType === 'VENDOR'
      ? 'KYC & Fleet Docs'
      : entityType === 'DRIVER'
        ? 'DL & KYC Docs'
        : 'KYC Documents';

  const detailsLabel =
    entityType === 'DRIVER' ? 'Driver Details' : 'Full Details';

  // Compute state for each of the 5 stages
  const stage1State: StepState = 'done';
  const stage2State: StepState = isCompleted || hasFullDetails ? 'done' : 'active';
  const stage3State: StepState = isCompleted || docsVerified
    ? 'done'
    : isRejected || isCorrections
      ? 'rejected'
      : docsSubmitted
        ? 'active'
        : hasFullDetails
          ? 'active'
          : 'pending';
  const stage4State: StepState = isCompleted
    ? 'done'
    : isRejected || isCorrections
      ? 'rejected'
      : docsVerified || docsSubmitted
        ? 'active'
        : 'pending';
  const stage5State: StepState = isCompleted ? 'done' : 'pending';

  const steps: Array<{
    num: number;
    label: string;
    sub: string;
    state: StepState;
    tabTarget?: 'overview' | 'documents';
  }> = [
    {
      num: 1,
      label: 'Request',
      sub: 'Submitted',
      state: stage1State,
    },
    {
      num: 2,
      label: detailsLabel,
      sub: stage2State === 'done' ? 'Verified Info' : 'Pending Info',
      state: stage2State,
      tabTarget: 'overview',
    },
    {
      num: 3,
      label: docsLabel,
      sub:
        stage3State === 'done'
          ? 'All Verified'
          : stage3State === 'rejected'
            ? 'Action Needed'
            : docsSubmitted
              ? 'Under Review'
              : 'Awaiting Docs',
      state: stage3State,
      tabTarget: 'documents',
    },
    {
      num: 4,
      label: 'Admin Approval',
      sub:
        stage4State === 'done'
          ? 'Approved'
          : isRejected
            ? 'Rejected'
            : isCorrections
              ? 'Update Req.'
              : 'Pending',
      state: stage4State,
    },
    {
      num: 5,
      label: 'Completed',
      sub: stage5State === 'done' ? 'Active Account' : 'Locked',
      state: stage5State,
    },
  ];

  const getColors = (state: StepState) => {
    switch (state) {
      case 'done':
        return {
          circleBg: '#10B981',
          circleBorder: '#10B981',
          circleText: '#FFFFFF',
          labelColor: '#0F172A',
          subColor: '#059669',
          lineColor: '#10B981',
        };
      case 'active':
        return {
          circleBg: '#FFF7ED',
          circleBorder: '#F4510B',
          circleText: '#F4510B',
          labelColor: '#0F172A',
          subColor: '#F4510B',
          lineColor: '#E2E8F0',
        };
      case 'rejected':
        return {
          circleBg: '#FEF2F2',
          circleBorder: '#EF4444',
          circleText: '#EF4444',
          labelColor: '#991B1B',
          subColor: '#DC2626',
          lineColor: '#FCA5A5',
        };
      default:
        return {
          circleBg: '#F8FAFC',
          circleBorder: '#CBD5E1',
          circleText: '#94A3B8',
          labelColor: '#64748B',
          subColor: '#94A3B8',
          lineColor: '#E2E8F0',
        };
    }
  };

  return (
    <div
      style={{
        background: '#FFFFFF',
        border: '1px solid #E2E8F0',
        borderRadius: 12,
        padding: '14px 18px',
        marginBottom: 16,
      }}
      aria-label="Registration and Approval Stages"
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 12,
        }}
      >
        <span style={{ fontSize: 12, fontWeight: 700, color: '#475569', letterSpacing: '0.4px', textTransform: 'uppercase' }}>
          Onboarding &amp; Approval Process
        </span>
        <span style={{ fontSize: 11.5, fontWeight: 600, color: isCompleted ? '#059669' : isRejected ? '#DC2626' : '#F4510B' }}>
          {isCompleted ? 'Registration Completed' : isRejected ? 'Rejected' : isCorrections ? 'Corrections Requested' : 'In Progress'}
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 6, overflowX: 'auto' }}>
        {steps.map((step, idx) => {
          const colors = getColors(step.state);
          const clickable = Boolean(onStepClick && step.tabTarget);
          return (
            <React.Fragment key={step.num}>
              <div
                onClick={() => clickable && step.tabTarget && onStepClick?.(step.tabTarget)}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  minWidth: 96,
                  flex: 1,
                  cursor: clickable ? 'pointer' : 'default',
                  textAlign: 'center',
                }}
              >
                <div
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    background: colors.circleBg,
                    border: `2px solid ${colors.circleBorder}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 12,
                    fontWeight: 700,
                    color: colors.circleText,
                    marginBottom: 6,
                  }}
                >
                  {step.state === 'done' ? (
                    <Check size={14} color="#FFFFFF" />
                  ) : step.state === 'rejected' ? (
                    <AlertCircle size={14} color="#EF4444" />
                  ) : (
                    step.num
                  )}
                </div>
                <div style={{ fontSize: 12, fontWeight: 700, color: colors.labelColor, lineHeight: 1.2 }}>
                  {step.label}
                </div>
                <div style={{ fontSize: 11, fontWeight: 500, color: colors.subColor, marginTop: 2 }}>
                  {step.sub}
                </div>
              </div>

              {idx < steps.length - 1 && (
                <div
                  style={{
                    flex: 0.6,
                    height: 2,
                    background: colors.lineColor,
                    marginTop: 13,
                    minWidth: 16,
                  }}
                />
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};
