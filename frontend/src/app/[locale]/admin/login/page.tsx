import { Suspense } from "react";

import { LoginScreen } from "@/components/admin/AuthScreens";

export default function Page() {
  return (
    <Suspense>
      <LoginScreen />
    </Suspense>
  );
}
