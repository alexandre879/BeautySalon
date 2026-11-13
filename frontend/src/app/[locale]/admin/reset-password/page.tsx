import { Suspense } from "react";

import { ResetScreen } from "@/components/admin/AuthScreens";

export default function Page() {
  return (
    <Suspense>
      <ResetScreen />
    </Suspense>
  );
}
