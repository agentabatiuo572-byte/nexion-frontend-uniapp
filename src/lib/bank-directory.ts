import type { BankDirectoryEntry } from "@/api/bank-withdrawal-api";
import { UNICODE_MARK_RE } from "@/lib/native-unicode-regex";

const POPULAR_CODES = ["VCB", "CTG", "BIDV", "AGR", "TCB", "MB", "ACB", "VPB"];
const ALIASES: Readonly<Record<string, readonly string[]>> = {
  CTG: ["Cong Thuong"],
  VCB: ["Ngoai Thuong"],
  BIDV: ["Dau tu Phat trien"],
  AGR: ["Nong nghiep"],
  TCB: ["Ky Thuong"],
  MB: ["Quan Doi", "Military"],
  ACB: ["A Chau"],
  VPB: ["Viet Nam Thinh Vuong"],
  STB: ["Sai Gon Thuong Tin"],
  LVB: ["LienVietPostBank", "Buu Dien Lien Viet"],
  VCAPB: ["Ban Viet", "Viet Capital"],
  DAB: ["Vikki", "Dong A"],
  OJB: ["MBV", "Dai Duong"],
  SEAB: ["Dong Nam A"],
  MSB: ["Maritime", "Hang Hai"],
  EIB: ["Xuat Nhap Khau"],
  HDB: ["Phat trien TPHCM"],
  SHB: ["Sai Gon Ha Noi"],
  NAB: ["Nam A"],
  BAB: ["Bac A"],
  OCB: ["Phuong Dong", "Orient"],
  KLB: ["Kien Long"],
  VAB: ["Viet A"],
  PGB: ["Petrolimex", "Xang dau"],
  SGB: ["Sai Gon Cong Thuong"],
  SCB: ["Sai Gon"],
  BVB: ["Bao Viet"],
  GPB: ["Dau khi Toan cau"],
  YOLO: ["VPDirect"],
  SHBVN: ["Shinhan"],
  NCB: ["Quoc Dan"],
  ABB: ["An Binh"],
  VIB: ["Quoc Te"],
  TPB: ["Tien Phong"],
  VIETB: ["Viet Nam Thuong Tin"],
  WOO: ["Woori"],
  IVB: ["Indovina"],
  VRB: ["Viet Nga"],
  HLB: ["Hong Leong"],
  PBVN: ["Public Bank"],
};

function foldVietnamese(value: string): string {
  return Array.from(value.normalize("NFD")).filter(char => !UNICODE_MARK_RE.test(char)).join("").replace(/[đĐ]/g, "D");
}

/** Preserve one trailing space while the user is still entering the name. */
export function normalizeBankHolderDraft(value: string): string {
  return foldVietnamese(value).toUpperCase().replace(/\s+/g, " ").trimStart();
}

function searchText(value: string): string {
  return foldVietnamese(value).toLowerCase().replace(/\s+/g, "");
}

export function bankDirectory(banks: readonly BankDirectoryEntry[]) {
  const byCode = new Map(banks.map(bank => [bank.code, bank]));
  const popular = POPULAR_CODES.flatMap(code => {
    const bank = byCode.get(code);
    return bank ? [bank] : [];
  });
  const all = [...banks].sort((a, b) => a.name.localeCompare(b.name, "en"));
  return { popular, all };
}

export function searchBankDirectory(banks: readonly BankDirectoryEntry[], query: string): readonly BankDirectoryEntry[] {
  const search = searchText(query);
  if (!search) return banks;
  return banks.filter(bank => [bank.code, bank.name, ...(ALIASES[bank.code] ?? [])]
    .some(value => searchText(value).includes(search)));
}
