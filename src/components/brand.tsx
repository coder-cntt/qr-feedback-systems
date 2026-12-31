import Image from "next/image";
import { connection } from "next/server";

import { getCachedSettings } from "@/lib/public-data";
import type { Settings } from "@/lib/backend/settings";

type BrandInfo = Pick<
  Settings,
  "orgName" | "logoPath" | "operatorName" | "supportName"
>;

const FALLBACK: BrandInfo = {
  orgName: "HÒM THƯ GÓP Ý",
  logoPath: "",
  operatorName: "",
  supportName: "",
};

/** Tên và logo do ADMIN đặt. Mất kết nối dữ liệu thì dùng tên chung. */
export async function getBrand(): Promise<BrandInfo> {
  await connection();

  try {
    return await getCachedSettings();
  } catch (error) {
    console.error("Load settings failed:", error);

    return FALLBACK;
  }
}

export function BrandLogo({ brand }: { brand: BrandInfo }) {
  return (
    <div className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white">
      {brand.logoPath ? (
        <Image
          src={brand.logoPath}
          alt={`Logo ${brand.orgName}`}
          fill
          sizes="44px"
          className="object-contain p-0.5"
        />
      ) : (
        <span
          aria-hidden="true"
          className="flex h-full w-full items-center justify-center bg-primary-light text-sm font-extrabold text-primary-dark"
        >
          QR
        </span>
      )}
    </div>
  );
}
