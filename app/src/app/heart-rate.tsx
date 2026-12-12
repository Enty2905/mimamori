import { Protected } from "../core/auth/RoleGuard";
import { useAuthStore } from "../core/auth/useAuthStore";
import { HeartRateScreen } from "../features/heart-rate/HeartRateScreen";

export default function HeartRateRoute() {
  const owner = useAuthStore(state => state.userId);
  return (
    <Protected role="ELDERLY">
      {owner !== null && <HeartRateScreen key={owner} owner={owner} />}
    </Protected>
  );
}
