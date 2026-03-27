import { z } from 'zod';
import {
  AppealDecision,
  AppealLevel,
  AuthorizationStatus,
  PlatformType,
  RequestType,
  ReviewDecision,
  ServiceType,
  Urgency,
} from '@prisma/client';

export const procedureSchema = z.object({
  code: z.string().min(1),
  description: z.string().optional(),
  quantity: z.number().int().positive().optional(),
});

export const createAuthorizationSchema = z.object({
  externalId: z.string().min(1).optional(),
  patientId: z.string().min(1),
  providerId: z.string().min(1),
  facilityId: z.string().optional(),
  requestType: z.nativeEnum(RequestType),
  serviceType: z.nativeEnum(ServiceType),
  requestedProcedures: z.array(procedureSchema).min(1),
  diagnosisCodes: z.array(z.string().min(1)),
  admissionDate: z.string().datetime().optional(),
  dischargeDate: z.string().datetime().optional(),
  urgency: z.nativeEnum(Urgency),
  clinicalNotes: z.string().optional(),
  supportingDocuments: z.array(z.record(z.unknown())).optional(),
  submit: z.boolean().optional(),
});

export const patchAuthorizationSchema = z.object({
  clinicalNotes: z.string().optional(),
  requestedProcedures: z.array(procedureSchema).optional(),
  diagnosisCodes: z.array(z.string()).optional(),
  admissionDate: z.string().datetime().nullable().optional(),
  dischargeDate: z.string().datetime().nullable().optional(),
  urgency: z.nativeEnum(Urgency).optional(),
});

export const listAuthorizationsQuerySchema = z.object({
  status: z.nativeEnum(AuthorizationStatus).optional(),
  requestType: z.nativeEnum(RequestType).optional(),
  serviceType: z.nativeEnum(ServiceType).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  limit: z.coerce.number().min(1).max(100).optional(),
  cursor: z.string().optional(),
});

export const clinicalCriterionSchema = z.object({
  criteriaSet: z.enum(['MCG', 'INTERQUAL', 'CUSTOM']),
  version: z.string(),
  criteriaId: z.string(),
  met: z.boolean(),
});

export const createReviewSchema = z.object({
  reviewType: z.string().min(1),
  clinicalCriteria: z.array(clinicalCriterionSchema).min(1),
  notes: z.string().optional(),
  submitDraft: z.boolean().optional(),
});

export const patchReviewSchema = z.object({
  clinicalCriteria: z.array(clinicalCriterionSchema).optional(),
  notes: z.string().optional(),
});

export const finalizeDecisionSchema = z.object({
  decision: z.nativeEnum(ReviewDecision),
  decisionReason: z.string().optional(),
  denyReasonCode: z.string().optional(),
  denyReasonText: z.string().optional(),
  approvedDays: z.number().int().positive().optional(),
  approvedProcedures: z.array(procedureSchema).optional(),
});

export const createAppealSchema = z.object({
  level: z.nativeEnum(AppealLevel),
  submittedBy: z.string().min(1),
  dueDate: z.string().datetime().optional(),
});

export const patchAppealDecisionSchema = z.object({
  decision: z.nativeEnum(AppealDecision),
});

export const createPlatformSchema = z.object({
  name: z.string().min(1),
  platformType: z.nativeEnum(PlatformType),
  webhookUrl: z
    .preprocess((v) => (v === '' ? undefined : v), z.string().url().optional())
    .optional(),
  allowedScopes: z.array(z.string()).optional(),
  rateLimitPerHour: z.number().int().positive().optional(),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});
