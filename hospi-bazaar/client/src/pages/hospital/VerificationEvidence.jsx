import { useState } from 'react';
import { api, uploadFile } from '../../api.js';
import { FileLink } from '../../components/common.jsx';
import { Alert, useToast } from '../../components/ui.jsx';

export default function VerificationEvidence({ hospital, evidence, reload }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const fileUrl = async (name, existing) => {
      const file = fields.get(name);
      return file?.size ? (await uploadFile(file, { purpose: 'hospital-verification' })).url : existing || null;
    };
    setBusy(true);
    setError('');
    try {
      await api('/hospitals/me/verification-evidence', { method: 'PUT', body: {
        issuing_authority: fields.get('issuing_authority').trim(),
        evidence_type: fields.get('evidence_type'),
        expires_on: fields.get('expires_on') || null,
        abdm_facility_id: fields.get('abdm_facility_id').trim() || null,
        certificate_url: await fileUrl('certificate', evidence?.certificate_url),
        authorization_url: await fileUrl('authorization', evidence?.authorization_url),
      } });
      await api('/hospitals/me/request-verification', { method: 'POST' });
      await reload();
      toast('Verification requested');
    } catch (e) {
      setError(e.message);
      await reload();
    } finally {
      setBusy(false);
    }
  }

  return <form className="stack" onSubmit={submit}>
    <Alert>{error}</Alert>
    <p>Upload the official registration or licence for this facility.</p>
    <label>Evidence type <select name="evidence_type" defaultValue={evidence?.evidence_type || 'facility_registration'}>
      <option value="facility_registration">Clinical establishment registration</option>
      <option value="facility_licence">Hospital or facility licence</option>
      {hospital.hospital_type === 'government' && <option value="government_order">Official government establishment order</option>}
    </select></label>
    <label>Issuing authority <input name="issuing_authority" defaultValue={evidence?.issuing_authority} required maxLength={150} /></label>
    <label>Expiry date (if applicable) <input name="expires_on" type="date" defaultValue={evidence?.expires_on} /></label>
    <label>ABDM Facility ID (optional) <input name="abdm_facility_id" inputMode="numeric" pattern="[0-9]{12}" maxLength={12} defaultValue={evidence?.abdm_facility_id} /></label>
    <label>Facility certificate <input name="certificate" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" required={!evidence?.certificate_url} /></label>
    {evidence?.certificate_url && <FileLink url={evidence.certificate_url}>Current facility certificate</FileLink>}
    <label>Procurement authorization letter (if requested) <input name="authorization" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" /></label>
    {evidence?.authorization_url && <FileLink url={evidence.authorization_url}>Current authorization letter</FileLink>}
    <div><button className="btn" disabled={busy}>{busy ? 'Submitting…' : 'Submit for verification'}</button></div>
  </form>;
}
