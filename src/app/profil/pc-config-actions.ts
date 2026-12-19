"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { pcConfigSchema } from "@/lib/pc-config";

export async function updatePcConfigAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  if (!checkRateLimit(user.id, "updatePcConfig")) redirect("/profil/parametres?pcConfig=rate_limited");
  const parsed = pcConfigSchema.safeParse({
    cpu: formData.get("cpu") ?? "",
    gpu: formData.get("gpu") ?? "",
    ram: formData.get("ram") ?? "",
    peripherals: formData.get("peripherals") ?? "",
  });
  if (!parsed.success) redirect("/profil/parametres?pcConfig=invalide");
  await prisma.userPcConfig.upsert({
    where: { userId: user.id },
    create: { userId: user.id, ...parsed.data },
    update: { ...parsed.data },
  });
  revalidatePath("/profil/parametres");
  revalidatePath(`/potes/${user.id}`, "layout");
  redirect("/profil/parametres?pcConfig=ok");
}
