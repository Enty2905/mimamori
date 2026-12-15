import { useLocalSearchParams } from "expo-router";
import { Protected } from "../core/auth/RoleGuard";
import { FriendChatScreen } from "../features/family/FriendChatScreen";

export default function FriendChatRoute() {
  const { handle } = useLocalSearchParams<{ handle: string }>();
  return (
    <Protected role="ELDERLY">
      <FriendChatScreen handle={handle} />
    </Protected>
  );
}
