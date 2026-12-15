import { Protected } from "../core/auth/RoleGuard";
import { FriendsScreen } from "../features/friends/FriendsScreen";

export default function FriendsRoute() {
  return (
    <Protected role="ELDERLY">
      <FriendsScreen />
    </Protected>
  );
}
