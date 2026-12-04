import { redirect } from "next/navigation";
import { getSsrStaffSession } from "@/server/auth/ssr";

export const dynamic = "force-dynamic";

export default async function DeskIndexPage() {
  const staff = await getSsrStaffSession();
  if (!staff) {
    redirect("/desk/login");
  }
  redirect("/desk/queue");
}
