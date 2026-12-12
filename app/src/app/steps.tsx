import { Protected } from "../core/auth/RoleGuard";
import { StepCounterScreen } from "../features/steps/StepCounterScreen";

export default function StepsRoute() {
  return (
    <Protected role="ELDERLY">
      <StepCounterScreen />
    </Protected>
  );
}
