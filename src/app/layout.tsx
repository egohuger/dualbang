import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "双想炮 · DualBang — 正反双 AI 思辨与共识推演",
  description:
    "输入一个复杂问题，让正反双方 AI 火力全开深度交锋、结合事实库拆解风险与收益，最终收敛出清晰可执行的统一结论。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen bg-[#FAFAFA] text-slate-900 antialiased selection:bg-slate-900 selection:text-white">
        {children}
      </body>
    </html>
  );
}
