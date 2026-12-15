import { useContext } from 'react';
import { RegistrationRequestsContext } from './RegistrationRequestsContext';
import RegistrationRequestsPage from './RegistrationRequestsPage';

export default function ConnectedRegistrationRequests({ embedded = false }) {
  const data = useContext(RegistrationRequestsContext);
  return <RegistrationRequestsPage key={data?.scope} embedded={embedded} requests={data?.requests ?? null} loading={data?.loading} loadError={data?.error}
    onRetry={data?.refresh} onApprove={data?.approve} onReject={data?.reject} allowRejectionReason={false} managedRequests />;
}
