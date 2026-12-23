import { Navigate } from "react-router-dom";
import { api, type PublicList } from "../api";
import { useAsync } from "../components";

export function LegacyMandat() {
  const { data } = useAsync(() => api<PublicList>("/api/public"), []);
  if (!data) return null;
  const current = data.competitions[0];
  return <Navigate to={current ? `/c/${current.slug}/mandat` : "/"} replace />;
}
