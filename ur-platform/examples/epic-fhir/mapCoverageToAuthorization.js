/**
 * Example mapping from FHIR R4 CoverageEligibilityRequest-style payload
 * to UR `POST /authorizations` JSON.
 *
 * Epic and other EHRs: adapt field mappings to your interface bundle / CDS hooks.
 *
 * @param {object} fhirCER - CoverageEligibilityRequest resource (+ contained Patient, Coverage if needed)
 * @param {object} context - { platformPatientId, platformProviderId, facilityId? }
 */
function mapCoverageEligibilityRequestToAuthorization(fhirCER, context) {
  const priority = fhirCER.priority?.coding?.[0]?.code;
  const urgency =
    priority === 'stat' ? 'EMERGENT' : priority === 'asap' ? 'URGENT' : 'ROUTINE';

  return {
    externalId: fhirCER.id || fhirCER.identifier?.[0]?.value,
    patientId: context.platformPatientId,
    providerId: context.platformProviderId,
    facilityId: context.facilityId,
    requestType: 'PROSPECTIVE',
    serviceType: 'OUTPATIENT',
    requestedProcedures: (fhirCER.item || []).map((item) => ({
      code: item.productOrService?.coding?.[0]?.code || 'UNKNOWN',
      description: item.productOrService?.coding?.[0]?.display,
      quantity: item.quantity?.value,
    })),
    diagnosisCodes: (fhirCER.supportingInfo || [])
      .map((s) => s.diagnosis?.[0]?.diagnosisCodeableConcept?.coding?.[0]?.code)
      .filter(Boolean),
    urgency,
    clinicalNotes: `Mapped from FHIR CoverageEligibilityRequest/${fhirCER.id}`,
    submit: true,
  };
}

/**
 * Illustrative ClaimResponse snippet after UR decision (adapt to payer/EHR contract).
 */
function decisionToClaimResponseShape({ authorizationId, decision, patientReference }) {
  return {
    resourceType: 'ClaimResponse',
    status: 'active',
    type: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/claim-type', code: 'professional' }] },
    patient: patientReference,
    outcome: decision === 'APPROVED' ? 'complete' : 'error',
    disposition: `UR decision for ${authorizationId}: ${decision}`,
  };
}

module.exports = {
  mapCoverageEligibilityRequestToAuthorization,
  decisionToClaimResponseShape,
};
