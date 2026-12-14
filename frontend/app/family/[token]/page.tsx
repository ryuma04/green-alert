import { Suspense } from "react";
import { FamilyTrackerClient } from "@/components/FamilyTrackerClient";

export default function FamilyTrackerPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-xl mx-auto py-12">
          <div className="card-brutal text-center font-bold">
            Loading live ambulance status...
          </div>
        </div>
      }
    >
      <FamilyTrackerClient />
    </Suspense>
  );
}
