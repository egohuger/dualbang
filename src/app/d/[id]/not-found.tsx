import Link from "next/link";
import { Scale } from "lucide-react";

export default function DebateNotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAFAFA] px-4 text-center">
      <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-white">
        <Scale className="h-6 w-6" />
      </span>
      <h1 className="text-xl font-semibold text-slate-900">未找到该思辨记录</h1>
      <p className="mt-2 text-sm text-slate-500">
        该分享链接可能已被删除或地址有误。
      </p>
      <Link
        href="/"
        className="mt-6 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800"
      >
        返回首页发起新思辨
      </Link>
    </div>
  );
}
