import { Suspense } from "react";

import { ForgotScreen } from "@/components/admin/AuthScreens";

export default function Page() {
  return (
    <Suspense>
      <ForgotScreen />
    </Suspense>
  );
}
