import Image from "next/image";
import { connection } from "next/server";

import { getCachedSettings } from "@/lib/public-data";
import { DEFAULT_SETTINGS, type Settings } from "@/lib/settings";

type BrandInfo = Pick<
  Settings,
  "orgName" | "logoPath" | "operatorName" | "supportName"
>;

/** Tên và logo do ADMIN đặt. Mất kết nối thì dùng giá trị mặc định. */
export async function getBrand(): Promise<BrandInfo> {
  await connection();

  try {
    return await getCachedSettings();
  } catch (error) {
    console.error("Load settings failed:", error);

    return DEFAULT_SETTINGS;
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
