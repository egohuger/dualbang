# 双想炮 · DualBang — 正反双 AI 思辨与共识推演

输入一个复杂问题，让正反双方 AI 围绕收益与风险进行多轮结构化交锋，最终由中立裁判收敛出一份清晰、可执行的统一结论。

## 核心特性

- **结构化多轮思辨**：支持 2 轮快速 / 3 轮深度模式（核心立论 → 针锋相对 → 边界与共识 → 最终统一结论）。
- **OpenAI 兼容协议**：一套配置兼容 DeepSeek、OpenAI、OpenRouter、硅基流动、OneAPI、Ollama 等，且支持为正方、反方、裁判分别指定不同模型。
- **实时流式输出**：基于 SSE（Server-Sent Events），支持随时中止推演。
- **SQLite 持久化与一键分享**：服务端自动保存每次推演记录，点击「分享链接」即可生成 `/d/<id>` 独立只读页面发给他人查看，并支持导出 Markdown。
- **零原生编译依赖**：基于 Node.js 内置 `node:sqlite`，跨平台部署稳定。

## 快速开始（本地运行）

> 环境要求：Node.js >= 22.13

1. 复制环境变量配置并填入你的大模型 API Key：

```bash
cp .env.example .env
```

2. 安装依赖并启动：

```bash
npm install
npm run dev
```

访问 `http://localhost:3000`。

> 如果暂时没有 API Key，可以在 `.env` 中设置 `DEMO_MODE=true` 体验完整流式演示流程。

## 服务器部署（推荐 Docker Compose）

1. 将项目目录上传到服务器，在项目根目录创建 `.env`（可参考 `.env.example`）：

```env
LLM_BASE_URL=https://api.deepseek.com/v1
LLM_API_KEY=sk-xxxxxxxx
LLM_MODEL=deepseek-chat
```

2. 一键构建并后台启动：

```bash
docker compose up -d --build
```

服务默认监听 `3000` 端口，SQLite 数据持久化在宿主机 `./data/debates.db`。如前面挂了 Nginx 反向代理，建议为 `/api/debates` 关闭代理缓冲以保证流式输出实时到达：

```nginx
location /api/debates {
    proxy_pass http://127.0.0.1:3000;
    proxy_buffering off;
    proxy_cache off;
    proxy_read_timeout 300s;
}
```

## 许可证

[MIT](LICENSE)
