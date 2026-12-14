import { redirect } from "next/navigation";

export const metadata = { title: "Seller profile" };

/** The seller profile now lives in the Account Brain as its read-only Summary. */
export default function SellerPage() {
  redirect("/brain?s=profile");
}
