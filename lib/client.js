window.__ModuleLoader__.load({
	id: "dsh-feiyu-zeta",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		// \0rolldown/runtime.js
		var __create = Object.create;
		var __defProp = Object.defineProperty;
		var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
		var __getOwnPropNames = Object.getOwnPropertyNames;
		var __getProtoOf = Object.getPrototypeOf;
		var __hasOwnProp = Object.prototype.hasOwnProperty;
		var __copyProps = (to, from, except, desc) => {
			if (from && typeof from === "object" || typeof from === "function") for (var keys = __getOwnPropNames(from), i = 0, n = keys.length, key; i < n; i++) {
				key = keys[i];
				if (!__hasOwnProp.call(to, key) && key !== except) __defProp(to, key, {
					get: ((k) => from[k]).bind(null, key),
					enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable
				});
			}
			return to;
		};
		var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(isNodeMode || !mod || !mod.__esModule || !__hasOwnProp.call(mod, "default") ? __defProp(target, "default", {
			value: mod,
			enumerable: true
		}) : target, mod));
		let react = require("react");
		react = __toESM(react, 1);
		// src/shared/http-paths.ts
		const PLUGIN_NAMESPACE = "/plugins/dsh-feiyu-zeta";
		const QQBOT_API_PATH = `${PLUGIN_NAMESPACE}/qqbot`;
		const COMPANION_API_PATH = `${PLUGIN_NAMESPACE}/api`;
		// src/shared/image-models.ts
		const GEMINI_ALL_RATIOS = [
			"auto",
			"1:1",
			"2:3",
			"3:2",
			"3:4",
			"4:3",
			"4:5",
			"5:4",
			"9:16",
			"16:9",
			"21:9",
			"1:4",
			"4:1",
			"1:8",
			"8:1"
		];
		const GEMINI_LITE_RATIOS = [
			"auto",
			"1:1",
			"3:2",
			"2:3",
			"4:3",
			"3:4",
			"16:9",
			"9:16",
			"5:4",
			"4:5",
			"21:9"
		];
		const GPT_26_RATIOS = [
			"auto",
			"1:1",
			"3:2",
			"2:3",
			"4:3",
			"3:4",
			"5:4",
			"4:5",
			"16:9",
			"9:16",
			"2:1",
			"1:2",
			"21:9",
			"9:21",
			"3:1",
			"1:3"
		];
		const IMAGE_MODEL_SPECS = [
			{
				id: "gemini-nano-banana-2.1",
				label: "Nano Banana 2.1（官方版·按 token）",
				group: "Gemini Nano Banana 2.1",
				family: "nano-banana-2.1",
				description: "支持 1K/2K/4K、14 种比例、1-4 张输出与参考图编辑",
				sizes: GEMINI_ALL_RATIOS,
				allowExactPixelSize: false,
				resolutions: [
					"1K",
					"2K",
					"4K"
				],
				lowercaseResolution: false,
				maxN: 4,
				supportsOfficialFallback: false,
				supportsGoogleSearch: false,
				supportsVersion: false,
				supportsQuality: false,
				supportsOutputFormat: false,
				supportsOutputCompression: false,
				supportsBackground: false,
				supportsModeration: false,
				supportsComplexity: false,
				supportsGifParams: false,
				supportsSvgParams: false,
				svgModelRequired: false,
				gifAndSvgDisallowRefs: false
			},
			{
				id: "gemini-nano-banana-2.1-ext",
				label: "Nano Banana 2.1 Ext（按张计费）",
				group: "Gemini Nano Banana 2.1",
				family: "nano-banana-2.1",
				description: "按分辨率档位按张计费（n=1），可选 official_fallback 兜底",
				sizes: GEMINI_ALL_RATIOS,
				allowExactPixelSize: false,
				resolutions: [
					"1K",
					"2K",
					"4K"
				],
				lowercaseResolution: false,
				maxN: 1,
				supportsOfficialFallback: true,
				supportsGoogleSearch: false,
				supportsVersion: false,
				supportsQuality: false,
				supportsOutputFormat: false,
				supportsOutputCompression: false,
				supportsBackground: false,
				supportsModeration: false,
				supportsComplexity: false,
				supportsGifParams: false,
				supportsSvgParams: false,
				svgModelRequired: false,
				gifAndSvgDisallowRefs: false
			},
			{
				id: "gemini-3.1-flash-lite-image",
				label: "Nano Banana Lite（官方·极速低价）",
				group: "Gemini 3.1 Flash Lite",
				family: "gemini-flash-lite",
				description: "仅支持 1K 分辨率，不支持 Google Search，性价比最高（别名 nano-banana-2-lite）",
				aliases: ["nano-banana-2-lite"],
				sizes: GEMINI_LITE_RATIOS,
				allowExactPixelSize: false,
				resolutions: ["1K"],
				lowercaseResolution: false,
				maxN: 4,
				supportsOfficialFallback: false,
				supportsGoogleSearch: false,
				supportsVersion: false,
				supportsQuality: false,
				supportsOutputFormat: false,
				supportsOutputCompression: false,
				supportsBackground: false,
				supportsModeration: false,
				supportsComplexity: false,
				supportsGifParams: false,
				supportsSvgParams: false,
				svgModelRequired: false,
				gifAndSvgDisallowRefs: false
			},
			{
				id: "gemini-3.1-flash-lite-image-ext",
				label: "Nano Banana Lite Ext（极速低价）",
				group: "Gemini 3.1 Flash Lite",
				family: "gemini-flash-lite",
				description: "仅支持 1K 分辨率，最多 14 张参考图（别名 nano-banana-2-lite-ext）",
				aliases: ["nano-banana-2-lite-ext"],
				sizes: GEMINI_LITE_RATIOS,
				allowExactPixelSize: false,
				resolutions: ["1K"],
				lowercaseResolution: false,
				maxN: 4,
				supportsOfficialFallback: false,
				supportsGoogleSearch: false,
				supportsVersion: false,
				supportsQuality: false,
				supportsOutputFormat: false,
				supportsOutputCompression: false,
				supportsBackground: false,
				supportsModeration: false,
				supportsComplexity: false,
				supportsGifParams: false,
				supportsSvgParams: false,
				svgModelRequired: false,
				gifAndSvgDisallowRefs: false
			},
			{
				id: "gemini-3.1-flash-image-preview",
				label: "Nano Banana 2 标准版（Flash 3.1）",
				group: "Gemini 3.1 Flash Image",
				family: "gemini-flash",
				description: "支持 0.5K-4K、Google 搜索增强与 official_fallback（别名 nano-banana-2-ext）",
				aliases: ["nano-banana-2-ext"],
				sizes: GEMINI_ALL_RATIOS,
				allowExactPixelSize: false,
				resolutions: [
					"0.5K",
					"1K",
					"2K",
					"4K"
				],
				lowercaseResolution: false,
				maxN: 1,
				supportsOfficialFallback: true,
				supportsGoogleSearch: true,
				supportsVersion: false,
				supportsQuality: false,
				supportsOutputFormat: false,
				supportsOutputCompression: false,
				supportsBackground: false,
				supportsModeration: false,
				supportsComplexity: false,
				supportsGifParams: false,
				supportsSvgParams: false,
				svgModelRequired: false,
				gifAndSvgDisallowRefs: false
			},
			{
				id: "gemini-3.1-flash-image-preview-official",
				label: "Nano Banana 2 官方版（Flash 3.1 Official）",
				group: "Gemini 3.1 Flash Image",
				family: "gemini-flash",
				description: "支持 0.5K-4K 与 Google 搜索增强（别名 nano-banana-2）",
				aliases: ["nano-banana-2"],
				sizes: GEMINI_ALL_RATIOS,
				allowExactPixelSize: false,
				resolutions: [
					"0.5K",
					"1K",
					"2K",
					"4K"
				],
				lowercaseResolution: false,
				maxN: 1,
				supportsOfficialFallback: false,
				supportsGoogleSearch: true,
				supportsVersion: false,
				supportsQuality: false,
				supportsOutputFormat: false,
				supportsOutputCompression: false,
				supportsBackground: false,
				supportsModeration: false,
				supportsComplexity: false,
				supportsGifParams: false,
				supportsSvgParams: false,
				svgModelRequired: false,
				gifAndSvgDisallowRefs: false
			},
			{
				id: "gpt-image-2.6-flare",
				label: "GPT-Image-2.6 Flare（速度优先）",
				group: "GPT-Image 2.6",
				family: "gpt-image-2.6",
				description: "支持精确像素/15种比例、画质与规划强度、透明背景、GIF 与 SVG",
				sizes: GPT_26_RATIOS,
				allowExactPixelSize: true,
				resolutions: [
					"1K",
					"2K",
					"4K"
				],
				lowercaseResolution: true,
				maxN: 4,
				supportsOfficialFallback: false,
				supportsGoogleSearch: false,
				supportsVersion: false,
				supportsQuality: true,
				supportsOutputFormat: true,
				supportsOutputCompression: true,
				supportsBackground: true,
				supportsModeration: true,
				supportsComplexity: true,
				supportsGifParams: true,
				supportsSvgParams: true,
				svgModelRequired: true,
				gifAndSvgDisallowRefs: false
			},
			{
				id: "gpt-image-2.6-sunburst",
				label: "GPT-Image-2.6 Sunburst（精细编辑）",
				group: "GPT-Image 2.6",
				family: "gpt-image-2.6",
				description: "细节与多轮编辑一致性优先；支持像素尺寸、画质、透明背景、GIF 与 SVG",
				sizes: GPT_26_RATIOS,
				allowExactPixelSize: true,
				resolutions: [
					"1K",
					"2K",
					"4K"
				],
				lowercaseResolution: true,
				maxN: 4,
				supportsOfficialFallback: false,
				supportsGoogleSearch: false,
				supportsVersion: false,
				supportsQuality: true,
				supportsOutputFormat: true,
				supportsOutputCompression: true,
				supportsBackground: true,
				supportsModeration: true,
				supportsComplexity: true,
				supportsGifParams: true,
				supportsSvgParams: true,
				svgModelRequired: true,
				gifAndSvgDisallowRefs: false
			},
			{
				id: "gpt-image-2.6-ext",
				label: "GPT-Image-2.6 Ext（按张固定价）",
				group: "GPT-Image 2.6",
				family: "gpt-image-2.6-ext",
				description: "通过 version 选 flare/sunburst，n=1，按 version×resolution 固定计费",
				sizes: [
					"auto",
					"1:1",
					"3:2",
					"2:3",
					"4:3",
					"3:4",
					"5:4",
					"4:5",
					"16:9",
					"9:16",
					"21:9"
				],
				allowExactPixelSize: false,
				resolutions: [
					"1K",
					"2K",
					"4K"
				],
				lowercaseResolution: true,
				maxN: 1,
				supportsOfficialFallback: false,
				supportsGoogleSearch: false,
				supportsVersion: true,
				supportsQuality: true,
				supportsOutputFormat: true,
				supportsOutputCompression: false,
				supportsBackground: false,
				supportsModeration: false,
				supportsComplexity: true,
				supportsGifParams: false,
				supportsSvgParams: true,
				svgModelRequired: false,
				gifAndSvgDisallowRefs: true
			}
		];
		const CUSTOM_FALLBACK_SPEC = {
			id: "custom",
			label: "自定义生图模型",
			group: "自定义",
			family: "custom",
			description: "通用兼容模式，发送基础 prompt / size / resolution / n 参数",
			sizes: GEMINI_ALL_RATIOS,
			allowExactPixelSize: true,
			resolutions: [
				"0.5K",
				"1K",
				"2K",
				"4K"
			],
			lowercaseResolution: false,
			maxN: 4,
			supportsOfficialFallback: false,
			supportsGoogleSearch: false,
			supportsVersion: false,
			supportsQuality: false,
			supportsOutputFormat: false,
			supportsOutputCompression: false,
			supportsBackground: false,
			supportsModeration: false,
			supportsComplexity: false,
			supportsGifParams: false,
			supportsSvgParams: false,
			svgModelRequired: false,
			gifAndSvgDisallowRefs: false
		};
		function resolveImageModelSpec(modelId) {
			const clean = modelId.trim().toLowerCase();
			return IMAGE_MODEL_SPECS.find((s) => s.id.toLowerCase() === clean || s.aliases?.some((a) => a.toLowerCase() === clean)) ?? CUSTOM_FALLBACK_SPEC;
		}
		// src/shared/bind-protocol.ts
		const BIND_STATE_PATH = `${QQBOT_API_PATH}/bind`;
		const BIND_REFRESH_PATH = `${QQBOT_API_PATH}/bind/refresh`;
		const BIND_MANUAL_PATH = `${QQBOT_API_PATH}/bind/manual`;
		const BIND_UNBIND_PATH = `${QQBOT_API_PATH}/bind/unbind`;
		const BIND_RECONNECT_PATH = `${QQBOT_API_PATH}/bind/reconnect`;
		const BIND_CONFIG_PATH = `${QQBOT_API_PATH}/config`;
		// src/client/settings-draft.ts
		async function apiJson(path, options = {}) {
			const url = path.startsWith("/") ? path : `${COMPANION_API_PATH}/${path}`;
			const res = await fetch(url, {
				method: options.method || (options.body !== void 0 ? "POST" : "GET"),
				credentials: "same-origin",
				headers: options.body !== void 0 ? { "content-type": "application/json" } : void 0,
				body: options.body !== void 0 ? JSON.stringify(options.body) : void 0
			});
			const text = await res.text();
			let parsed = {};
			if (text) try {
				parsed = JSON.parse(text);
			} catch {
				parsed = { error: text };
			}
			if (!res.ok) {
				const errMsg = parsed?.error || `HTTP ${res.status}`;
				throw new Error(errMsg);
			}
			return parsed;
		}
		async function fileToBase64(file) {
			const buffer = await file.arrayBuffer();
			const bytes = new Uint8Array(buffer);
			let binary = "";
			const chunk = 32768;
			for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
			return btoa(binary);
		}
		function downloadBase64File(fileName, base64, mime = "application/octet-stream") {
			const raw = atob(base64);
			const bytes = new Uint8Array(raw.length);
			for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
			const blob = new Blob([bytes], { type: mime });
			const href = URL.createObjectURL(blob);
			const a = document.createElement("a");
			a.href = href;
			a.download = fileName;
			document.body.appendChild(a);
			a.click();
			a.remove();
			setTimeout(() => URL.revokeObjectURL(href), 5e3);
		}
		// src/client/bind-page.ts
		const h$5 = react.default.createElement;
		function formatConnectionBadge(conn) {
			if (!conn || conn.status === "unbound") return {
				cls: "dfy-badge dfy-badge-warn",
				text: "未连接"
			};
			if (conn.status === "connected") return {
				cls: "dfy-badge dfy-badge-ok",
				text: "网关已连接"
			};
			if (conn.status === "connecting") return {
				cls: "dfy-badge dfy-badge-brand",
				text: "正在连接..."
			};
			return {
				cls: "dfy-badge dfy-badge-warn",
				text: "连接断开 / 异常"
			};
		}
		function BindPage(props) {
			const [state, setState] = (0, react.useState)({ phase: "starting" });
			const [appId, setAppId] = (0, react.useState)("");
			const [appSecret, setAppSecret] = (0, react.useState)("");
			const [busy, setBusy] = (0, react.useState)(false);
			const [message, setMessage] = (0, react.useState)("");
			const [errMsg, setErrMsg] = (0, react.useState)("");
			const loadState = async () => {
				try {
					const next = await apiJson(BIND_STATE_PATH);
					setState(next);
					if (next.phase === "bound") props.onBound?.();
				} catch (err) {
					setErrMsg(err instanceof Error ? err.message : "读取绑定状态失败");
				}
			};
			(0, react.useEffect)(() => {
				loadState();
				const timer = setInterval(() => {
					loadState();
				}, 3500);
				return () => clearInterval(timer);
			}, []);
			const refreshQr = async () => {
				setBusy(true);
				setMessage("");
				setErrMsg("");
				try {
					setState(await apiJson(BIND_REFRESH_PATH, {
						method: "POST",
						body: {}
					}));
				} catch (err) {
					setErrMsg(err instanceof Error ? err.message : "刷新二维码失败");
				} finally {
					setBusy(false);
				}
			};
			const manualSubmit = async (ev) => {
				ev.preventDefault();
				setBusy(true);
				setMessage("");
				setErrMsg("");
				try {
					const next = await apiJson(BIND_MANUAL_PATH, {
						method: "POST",
						body: {
							appId,
							appSecret
						}
					});
					setState(next);
					if (next.phase === "bound") {
						setAppSecret("");
						setMessage("已保存并连接 QQ 机器人");
						props.onBound?.();
					} else if (next.phase === "failed") setErrMsg(next.reason);
				} catch (err) {
					setErrMsg(err instanceof Error ? err.message : "手动绑定失败");
				} finally {
					setBusy(false);
				}
			};
			const handleReconnect = async () => {
				setBusy(true);
				setMessage("");
				setErrMsg("");
				try {
					const next = await apiJson(BIND_RECONNECT_PATH, {
						method: "POST",
						body: {}
					});
					setState(next);
					setMessage("已发起 QQ 网关重连");
					props.onBound?.();
				} catch (err) {
					setErrMsg(err instanceof Error ? err.message : "重连失败");
				} finally {
					setBusy(false);
				}
			};
			const handleUnbind = async () => {
				setBusy(true);
				setMessage("");
				setErrMsg("");
				try {
					setState(await apiJson(BIND_UNBIND_PATH, {
						method: "POST",
						body: {}
					}));
					setMessage("已解除绑定");
				} catch (err) {
					setErrMsg(err instanceof Error ? err.message : "解绑失败");
				} finally {
					setBusy(false);
				}
			};
			const badge = state.phase === "bound" ? formatConnectionBadge(state.connection) : {
				cls: "dfy-badge dfy-badge-warn",
				text: "未绑定"
			};
			return h$5("div", { className: "dfy-grid-2" }, h$5("div", { className: "dfy-card" }, h$5("div", { className: "dfy-card-head" }, h$5("div", null, h$5("h3", { className: "dfy-card-title" }, "扫码连接 QQ 机器人"), h$5("p", { className: "dfy-card-desc" }, "使用手机 QQ 扫描官方授权二维码快速接入")), h$5("span", { className: badge.cls }, badge.text)), state.phase === "bound" ? h$5("div", { style: {
				display: "flex",
				flexDirection: "column",
				gap: "10px"
			} }, h$5("div", { className: "dfy-between" }, h$5("span", { className: "dfy-hint" }, `当前 AppID：${state.appId} · 已收消息 ${state.connection?.inboundCount ?? 0} 条`), h$5("div", { className: "dfy-row" }, h$5("button", {
				type: "button",
				className: "dfy-btn dfy-btn-secondary dfy-btn-sm",
				disabled: busy,
				onClick: handleReconnect
			}, "重新连接"), h$5("button", {
				type: "button",
				className: "dfy-btn dfy-btn-danger dfy-btn-sm",
				disabled: busy,
				onClick: handleUnbind
			}, "解除绑定"))), state.connection?.lastError ? h$5("div", { className: "dfy-toast dfy-toast-err" }, h$5("span", null, `连接异常：${state.connection.lastError}`)) : null) : h$5("div", { style: {
				display: "flex",
				flexDirection: "column",
				gap: "10px",
				alignItems: "flex-start"
			} }, h$5("div", { className: "dfy-row" }, h$5("button", {
				type: "button",
				className: "dfy-btn dfy-btn-secondary",
				disabled: busy,
				onClick: refreshQr
			}, state.phase === "waiting" ? "刷新二维码" : "生成绑定二维码"), h$5("span", { className: "dfy-hint" }, state.phase === "waiting" ? "请打开手机 QQ 扫码确认" : state.phase === "failed" ? `绑定失败：${state.reason}` : "点击生成二维码后扫码绑定")), state.phase === "waiting" && state.qrSvg ? h$5("div", {
				className: "dfy-qr-box",
				dangerouslySetInnerHTML: { __html: state.qrSvg }
			}) : null)), h$5("form", {
				onSubmit: manualSubmit,
				className: "dfy-card"
			}, h$5("div", null, h$5("h3", { className: "dfy-card-title" }, "手动填写凭据"), h$5("p", { className: "dfy-card-desc" }, "从 QQ 开放平台复制机器人 AppID 与 AppSecret")), h$5("div", { className: "dfy-field" }, h$5("label", { className: "dfy-label" }, "QQ Bot AppID"), h$5("input", {
				type: "text",
				className: "dfy-input",
				placeholder: "例如 102030405",
				value: appId,
				onChange: (e) => setAppId(e.target.value)
			})), h$5("div", { className: "dfy-field" }, h$5("label", { className: "dfy-label" }, "QQ Bot AppSecret"), h$5("input", {
				type: "password",
				className: "dfy-input",
				placeholder: "输入 AppSecret（保存后不会回显明文）",
				value: appSecret,
				onChange: (e) => setAppSecret(e.target.value)
			})), h$5("div", { className: "dfy-between" }, h$5("button", {
				type: "submit",
				className: "dfy-btn dfy-btn-primary",
				disabled: busy
			}, "保存并连接"), message ? h$5("span", {
				className: "dfy-hint",
				style: { color: "#059669" }
			}, message) : null, errMsg ? h$5("span", {
				className: "dfy-hint",
				style: { color: "#dc2626" }
			}, errMsg) : null)));
		}
		// src/client/model-select.ts
		const h$4 = react.default.createElement;
		const FALLBACK_EFFORTS = [
			{
				id: "none",
				name: "关闭 (none)"
			},
			{
				id: "minimal",
				name: "极低 (minimal)"
			},
			{
				id: "low",
				name: "低 (low)"
			},
			{
				id: "medium",
				name: "中 (medium)"
			},
			{
				id: "high",
				name: "高 (high)"
			},
			{
				id: "xhigh",
				name: "极高 (xhigh)"
			},
			{
				id: "max",
				name: "最高 (max)"
			}
		];
		function ModelSelect(props) {
			const currentVal = props.provider && props.model ? `${props.provider}:${props.model}` : "";
			const grouped = /* @__PURE__ */ new Map();
			const knownKeys = /* @__PURE__ */ new Set();
			for (const m of props.models) {
				const key = `${m.provider}:${m.id}`;
				knownKeys.add(key);
				const list = grouped.get(m.provider) ?? [];
				list.push(m);
				grouped.set(m.provider, list);
			}
			const defaultText = props.autoLabel || (props.defaultModel ? `自动选择（当前默认：${props.defaultModel.provider}:${props.defaultModel.model}）` : "自动选择（跟随宿主默认模型）");
			const reconcileEffort = (nextProvider, nextModel) => {
				if (!props.onReasoningEffortChange || !props.currentReasoningEffort) return;
				const effProvider = nextProvider || props.defaultModel?.provider || "";
				const effModel = nextModel || props.defaultModel?.model || "";
				if (!effProvider || !effModel) return;
				const found = props.models.find((m) => m.provider === effProvider && m.id === effModel);
				if (found?.reasoningKnown && !found.reasoning?.efforts.some((e) => e.id === props.currentReasoningEffort)) props.onReasoningEffortChange("");
			};
			const handleSelect = (val) => {
				if (!val) {
					props.onChange("", "");
					reconcileEffort("", "");
					return;
				}
				const idx = val.indexOf(":");
				if (idx < 0) {
					props.onChange("", val.trim());
					reconcileEffort("", val.trim());
				} else {
					const p = val.slice(0, idx).trim();
					const m = val.slice(idx + 1).trim();
					props.onChange(p, m);
					reconcileEffort(p, m);
				}
			};
			return h$4("div", { className: "dfy-field" }, h$4("label", { className: "dfy-label" }, props.label), h$4("select", {
				className: "dfy-select",
				value: currentVal,
				disabled: props.disabled,
				onChange: (e) => handleSelect(e.target.value)
			}, h$4("option", { value: "" }, defaultText), currentVal && !knownKeys.has(currentVal) ? h$4("option", { value: currentVal }, `${currentVal}（当前已配）`) : null, [...grouped.entries()].map(([providerName, items]) => h$4("optgroup", {
				key: providerName,
				label: providerName
			}, items.map((m) => {
				const key = `${m.provider}:${m.id}`;
				const title = m.name && m.name !== m.id ? `${m.name} (${m.id})` : m.id;
				const badge = props.imageOnlyHint && m.inputModalities?.includes("image") ? " [支持看图]" : "";
				return h$4("option", {
					key,
					value: key
				}, `${title}${badge}`);
			})))), props.models.length === 0 ? h$4("input", {
				type: "text",
				className: "dfy-input",
				placeholder: "暂未发现宿主模型列表，可手动填 provider:modelId（留空则自动）",
				value: currentVal,
				disabled: props.disabled,
				onChange: (e) => handleSelect(e.target.value)
			}) : null, props.hint ? h$4("span", { className: "dfy-hint" }, props.hint) : null);
		}
		function ReasoningEffortSelect(props) {
			const effectiveProvider = props.provider?.trim() || props.defaultModel?.provider || "";
			const effectiveModel = props.model?.trim() || props.defaultModel?.model || "";
			const matched = effectiveProvider && effectiveModel ? props.models.find((m) => m.provider === effectiveProvider && m.id === effectiveModel) : void 0;
			const known = matched?.reasoningKnown === true;
			const efforts = matched?.reasoning?.efforts ?? [];
			const supportsSelection = !known || efforts.length > 0;
			const current = props.reasoningEffort?.trim() || "";
			const optionList = known ? efforts : FALLBACK_EFFORTS;
			const hasCurrent = !current || optionList.some((e) => e.id === current);
			const defaultHint = matched?.reasoning?.defaultEffort ? `默认（模型默认：${matched.reasoning.defaultEffort}）` : props.defaultModel?.reasoningEffort && !props.provider && !props.model ? `默认（跟随宿主：${props.defaultModel.reasoningEffort}）` : "默认（跟随模型默认）";
			return h$4("div", { className: "dfy-field" }, h$4("label", { className: "dfy-label" }, props.label || "思考等级"), h$4("select", {
				className: "dfy-select",
				value: current,
				disabled: props.disabled || !supportsSelection && !current,
				onChange: (e) => props.onChange(e.target.value)
			}, h$4("option", { value: "" }, known && !efforts.length ? "当前模型不支持调节思考等级（默认）" : defaultHint), !hasCurrent ? h$4("option", { value: current }, `${current}（当前已配）`) : null, supportsSelection ? optionList.map((e) => h$4("option", {
				key: e.id,
				value: e.id
			}, e.description ? `${e.name || e.id} — ${e.description}` : e.name && e.name !== e.id ? `${e.name} (${e.id})` : e.id)) : null), !known ? h$4("span", { className: "dfy-hint" }, "未获取该模型的原生思考档位列表；如选择不支持的等级，发送时会自动回退默认") : efforts.length > 0 ? h$4("span", { className: "dfy-hint" }, `已按 ${effectiveProvider}:${effectiveModel} 的原生档位展示`) : h$4("span", { className: "dfy-hint" }, `${effectiveProvider}:${effectiveModel} 未声明可调节思考等级`));
		}
		// src/client/styles.ts
		const h$3 = react.default.createElement;
		const STYLE_TAG_ID = "dsh-feiyu-zeta/styles.css";
		const COMPANION_CSS = `
.dfy-root {
  --dfy-accent: #2563eb;
  --dfy-accent-hover: #1d4ed8;
  max-width: 940px;
  color: var(--dsw-alias-label-primary, #1f2937);
  font-size: 13px;
  line-height: 1.5;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.dfy-root *, .dfy-root *::before, .dfy-root *::after {
  box-sizing: border-box;
}
.dfy-hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  padding: 16px 20px;
  border-radius: 12px;
  background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-1, rgba(255, 255, 255, 0.85)));
  border: 1px solid var(--dsw-alias-border-l2, #e5e7eb);
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
}
.dfy-hero-main {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
}
.dfy-avatar {
  width: 52px;
  height: 52px;
  border-radius: 12px;
  overflow: hidden;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--dsw-alias-bg-layer-2, #f1f5f9);
  border: 1px solid var(--dsw-alias-border-l2, #e5e7eb);
  color: var(--dfy-accent, #2563eb);
}
.dfy-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.dfy-hero-title {
  margin: 0;
  font-size: 17px;
  font-weight: 600;
  line-height: 1.3;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.dfy-hero-sub {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--dsw-alias-label-tertiary, #6b7280);
  max-width: 520px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dfy-hero-badges {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.dfy-tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  overflow-x: auto;
  scrollbar-width: none;
  border-bottom: 1px solid var(--dsw-alias-border-l2, #e5e7eb);
  padding: 0 2px;
}
.dfy-tabs::-webkit-scrollbar {
  display: none;
}
.dfy-tab {
  appearance: none;
  background: transparent;
  border: 0;
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  color: var(--dsw-alias-label-tertiary, #6b7280);
  padding: 9px 12px 10px;
  cursor: pointer;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border-radius: 6px 6px 0 0;
  position: relative;
  transition: color 0.15s ease, background-color 0.15s ease;
}
.dfy-tab:hover {
  color: var(--dsw-alias-label-primary, #111827);
  background: var(--dsw-alias-interactive-bg-hover, rgba(15, 23, 42, 0.04));
}
.dfy-tab[data-active='true'] {
  color: var(--dfy-accent, #2563eb);
  font-weight: 600;
}
.dfy-tab[data-active='true']::after {
  content: '';
  position: absolute;
  left: 8px;
  right: 8px;
  bottom: -1px;
  height: 2px;
  border-radius: 2px 2px 0 0;
  background: var(--dfy-accent, #2563eb);
}
.dfy-card {
  border-radius: 12px;
  background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-1, rgba(255, 255, 255, 0.9)));
  border: 1px solid var(--dsw-alias-border-l2, #e5e7eb);
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.dfy-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.dfy-card-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary, #111827);
}
.dfy-card-desc {
  margin: 2px 0 0;
  font-size: 12px;
  color: var(--dsw-alias-label-tertiary, #6b7280);
}
.dfy-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
@media (max-width: 700px) {
  .dfy-grid-2 {
    grid-template-columns: 1fr;
  }
}
.dfy-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}
.dfy-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary, #374151);
}
.dfy-hint {
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary, #6b7280);
}
.dfy-input,
.dfy-textarea,
.dfy-select {
  width: 100%;
  font: inherit;
  font-size: 13px;
  color: var(--dsw-alias-label-primary, #111827);
  background: var(--dsw-alias-bg-base, #ffffff);
  border: 1px solid var(--dsw-alias-border-l2, #d1d5db);
  border-radius: 8px;
  padding: 8px 11px;
  outline: none;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.dfy-textarea {
  resize: vertical;
  min-height: 74px;
  line-height: 1.55;
}
.dfy-input:focus,
.dfy-textarea:focus,
.dfy-select:focus {
  border-color: var(--dfy-accent, #2563eb);
  box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12);
}
.dfy-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.dfy-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.dfy-btn {
  appearance: none;
  font: inherit;
  font-size: 12.5px;
  font-weight: 500;
  border-radius: 8px;
  padding: 7px 14px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border: 1px solid transparent;
  text-decoration: none;
  transition: background-color 0.15s ease, border-color 0.15s ease, opacity 0.15s ease, transform 0.08s ease;
}
.dfy-btn:active:not(:disabled) {
  transform: translateY(0.5px);
}
.dfy-btn:disabled {
  opacity: 0.52;
  cursor: not-allowed;
}
.dfy-btn-primary {
  background: var(--dfy-accent, #2563eb);
  color: #ffffff;
  border-color: transparent;
}
.dfy-btn-primary:hover:not(:disabled) {
  background: var(--dfy-accent-hover, #1d4ed8);
}
.dfy-btn-secondary {
  background: var(--dsw-alias-bg-layer-2, #f8fafc);
  color: var(--dsw-alias-label-primary, #1f2937);
  border-color: var(--dsw-alias-border-l2, #d1d5db);
}
.dfy-btn-secondary:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover, rgba(15, 23, 42, 0.06));
}
.dfy-btn-danger {
  background: rgba(220, 38, 38, 0.08);
  color: #dc2626;
  border-color: rgba(220, 38, 38, 0.25);
}
.dfy-btn-danger:hover:not(:disabled) {
  background: rgba(220, 38, 38, 0.14);
}
.dfy-btn-sm {
  padding: 4px 10px;
  font-size: 12px;
  border-radius: 6px;
}
.dfy-file-label {
  position: relative;
  overflow: hidden;
}
.dfy-file-label input[type='file'] {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
  width: 100%;
  height: 100%;
}
.dfy-toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 10px 12px;
  border-radius: 9px;
  background: var(--dsw-alias-bg-layer-2, rgba(15, 23, 42, 0.025));
  border: 1px solid var(--dsw-alias-border-l1, rgba(15, 23, 42, 0.06));
}
.dfy-toggle-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary, #111827);
}
.dfy-toggle-desc {
  font-size: 11.5px;
  color: var(--dsw-alias-label-tertiary, #6b7280);
  margin-top: 2px;
}
.dfy-switch {
  appearance: none;
  position: relative;
  width: 38px;
  height: 22px;
  border-radius: 999px;
  border: 0;
  padding: 0;
  flex-shrink: 0;
  cursor: pointer;
  background: var(--dsw-alias-border-l3, #cbd5e1);
  transition: background-color 0.18s ease;
}
.dfy-switch[aria-checked='true'] {
  background: var(--dfy-accent, #2563eb);
}
.dfy-switch::after {
  content: '';
  position: absolute;
  top: 2px;
  left: 2px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.18);
  transition: transform 0.18s ease;
}
.dfy-switch[aria-checked='true']::after {
  transform: translateX(16px);
}
.dfy-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}
@media (max-width: 680px) {
  .dfy-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.dfy-stat {
  border-radius: 10px;
  padding: 12px 14px;
  background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-1, #ffffff));
  border: 1px solid var(--dsw-alias-border-l2, #e5e7eb);
}
.dfy-stat-val {
  font-size: 20px;
  font-weight: 700;
  line-height: 1.2;
  color: var(--dsw-alias-label-primary, #111827);
}
.dfy-stat-lbl {
  font-size: 11.5px;
  color: var(--dsw-alias-label-tertiary, #6b7280);
  margin-top: 3px;
}
.dfy-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
  background: var(--dsw-alias-bg-layer-2, #f1f5f9);
  color: var(--dsw-alias-label-secondary, #475569);
  border: 1px solid var(--dsw-alias-border-l1, rgba(15, 23, 42, 0.08));
}
.dfy-badge-ok {
  background: rgba(16, 185, 129, 0.12);
  color: #059669;
  border-color: rgba(16, 185, 129, 0.28);
}
.dfy-badge-warn {
  background: rgba(245, 158, 11, 0.12);
  color: #d97706;
  border-color: rgba(245, 158, 11, 0.28);
}
.dfy-badge-brand {
  background: rgba(37, 99, 235, 0.1);
  color: var(--dfy-accent, #2563eb);
  border-color: rgba(37, 99, 235, 0.24);
}
.dfy-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.dfy-list-item {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border-radius: 9px;
  background: var(--dsw-alias-bg-layer-2, rgba(15, 23, 42, 0.02));
  border: 1px solid var(--dsw-alias-border-l1, rgba(15, 23, 42, 0.08));
}
.dfy-meme-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(136px, 1fr));
  gap: 10px;
}
.dfy-meme-card {
  border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l2, #e5e7eb);
  background: var(--dsw-alias-bg-base, #ffffff);
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  transition: transform 0.12s ease, box-shadow 0.12s ease;
}
.dfy-meme-card:hover {
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.08);
}
.dfy-meme-thumb {
  width: 100%;
  height: 92px;
  border-radius: 6px;
  background: var(--dsw-alias-bg-layer-2, #f8fafc);
  object-fit: contain;
}
.dfy-toast {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 14px;
  border-radius: 9px;
  font-size: 12.5px;
  font-weight: 500;
}
.dfy-toast-ok {
  background: rgba(16, 185, 129, 0.11);
  color: #047857;
  border: 1px solid rgba(16, 185, 129, 0.28);
}
.dfy-toast-err {
  background: rgba(239, 68, 68, 0.1);
  color: #dc2626;
  border: 1px solid rgba(239, 68, 68, 0.28);
}
.dfy-toast .dfy-btn-sm {
  background: transparent;
  color: inherit;
  padding: 2px 6px;
}
.dfy-photo-box {
  width: 128px;
  height: 128px;
  border-radius: 12px;
  border: 1px dashed var(--dsw-alias-border-l3, #cbd5e1);
  background: var(--dsw-alias-bg-layer-2, #f8fafc);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  flex-shrink: 0;
  color: var(--dsw-alias-label-tertiary, #9ca3af);
  font-size: 12px;
  text-align: center;
  padding: 6px;
}
.dfy-photo-box img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: 10px;
}
.dfy-qr-box {
  width: 196px;
  height: 196px;
  padding: 10px;
  background: #ffffff;
  border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l2, #e5e7eb);
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.dfy-qr-box svg {
  width: 100% !important;
  height: 100% !important;
  max-width: 100%;
  max-height: 100%;
  display: block;
}
`;
		function ensureCompanionStyles() {
			if (typeof document === "undefined") return;
			if (document.querySelector(`style[data-plugin-css="${STYLE_TAG_ID}"]`)) return;
			const style = document.createElement("style");
			style.dataset.plugin = "dsh-feiyu-zeta";
			style.dataset.pluginCss = STYLE_TAG_ID;
			style.textContent = COMPANION_CSS;
			document.head.appendChild(style);
		}
		function SwitchControl(props) {
			return h$3("div", { className: "dfy-toggle-row" }, h$3("div", null, h$3("div", { className: "dfy-toggle-title" }, props.title), props.description ? h$3("div", { className: "dfy-toggle-desc" }, props.description) : null), h$3("button", {
				type: "button",
				role: "switch",
				"aria-checked": props.checked ? "true" : "false",
				disabled: props.disabled,
				className: "dfy-switch",
				onClick: () => props.onChange(!props.checked)
			}));
		}
		function BigFishEmblem(props) {
			const size = props.size ?? 24;
			return h$3("svg", {
				width: size,
				height: size,
				viewBox: "0 0 24 24",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: 1.75,
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": "true"
			}, h$3("path", { d: "M6.5 12c.9-3.7 4-6.2 7.8-6.2 3.2 0 5.7 1.9 7.2 4.9-1.5 3-4 4.9-7.2 4.9-3.8 0-6.9-2.5-7.8-6.2Z" }), h$3("path", { d: "M6.5 12 2.5 8.5v7L6.5 12Z" }), h$3("circle", {
				cx: 16.5,
				cy: 10.7,
				r: 1,
				fill: "currentColor",
				stroke: "none"
			}));
		}
		// src/client/config-panel.ts
		const h$2 = react.default.createElement;
		function ConfigPanel(props) {
			const [cfg, setCfg] = (0, react.useState)(null);
			const [busy, setBusy] = (0, react.useState)(false);
			const [msg, setMsg] = (0, react.useState)("");
			const [err, setErr] = (0, react.useState)("");
			(0, react.useEffect)(() => {
				apiJson(BIND_CONFIG_PATH).then(setCfg).catch((e) => setErr(e instanceof Error ? e.message : "读取插件配置失败"));
			}, []);
			if (!cfg) return h$2("div", { className: "dfy-card" }, h$2("span", { className: "dfy-hint" }, err || "正在加载 QQ 运行配置..."));
			const savePatch = async (nextCfg, successText) => {
				setBusy(true);
				setMsg("");
				setErr("");
				try {
					const res = await apiJson(BIND_CONFIG_PATH, {
						method: "PATCH",
						body: nextCfg
					});
					setCfg(res.config);
					setMsg(successText || (res.persisted ? "配置已保存并持久化到当前 Profile" : "运行配置已立即生效（内存热更新）"));
				} catch (e) {
					setErr(e instanceof Error ? e.message : "保存失败");
				} finally {
					setBusy(false);
				}
			};
			const hasDisabledScope = cfg.access.c2cMode === "disabled" || cfg.access.groupMode === "disabled";
			return h$2("div", { className: "dfy-card" }, h$2("div", { className: "dfy-card-head" }, h$2("div", null, h$2("h3", { className: "dfy-card-title" }, "QQ 对话、访问控制与识图模型"), h$2("p", { className: "dfy-card-desc" }, "配置群聊旁听习惯、多气泡节奏、主模型与辅助视觉模型"))), hasDisabledScope ? h$2("div", { className: "dfy-toast dfy-toast-err" }, h$2("span", null, `当前访问策略已禁用${cfg.access.c2cMode === "disabled" ? "私聊" : ""}${cfg.access.c2cMode === "disabled" && cfg.access.groupMode === "disabled" ? "与" : ""}${cfg.access.groupMode === "disabled" ? "群聊" : ""}，机器人将不会回复相应消息。`), h$2("button", {
				type: "button",
				className: "dfy-btn dfy-btn-primary dfy-btn-sm",
				disabled: busy,
				onClick: () => {
					const updated = {
						...cfg,
						access: {
							...cfg.access,
							c2cMode: "open",
							groupMode: "open"
						}
					};
					setCfg(updated);
					savePatch(updated, "已开启私聊与群聊接收消息");
				}
			}, "一键开启私聊和群聊")) : null, h$2(SwitchControl, {
				title: "群聊仅在 @大肥鱼 时回复",
				description: "开启后强制仅 @才响应（仍会静默记录群聊上下文）；关闭后按群聊触发策略（默认仅 @/回复/叫名字时）决定是否开口",
				checked: cfg.requireMention,
				onChange: (checked) => setCfg({
					...cfg,
					requireMention: checked
				})
			}), h$2(SwitchControl, {
				title: "自然多气泡分句",
				description: "回复中含 ||| 分隔符时，拆分成多条连贯短气泡依次发送（代码框不受影响）",
				checked: cfg.multiBubble,
				onChange: (checked) => setCfg({
					...cfg,
					multiBubble: checked
				})
			}), h$2(SwitchControl, {
				title: "私聊开启流式推送",
				description: "开启后私聊逐步流式输出；关闭时则使用多气泡自然节奏分句发送",
				checked: cfg.streaming,
				onChange: (checked) => setCfg({
					...cfg,
					streaming: checked
				})
			}), h$2("div", { className: "dfy-grid-2" }, h$2("div", { className: "dfy-field" }, h$2("label", { className: "dfy-label" }, "私聊访问策略"), h$2("select", {
				className: "dfy-select",
				value: cfg.access.c2cMode,
				onChange: (e) => setCfg({
					...cfg,
					access: {
						...cfg.access,
						c2cMode: e.target.value
					}
				})
			}, h$2("option", { value: "open" }, "允许所有人 (open)"), h$2("option", { value: "allowlist" }, "仅白名单 (allowlist)"), h$2("option", { value: "disabled" }, "禁用私聊 (disabled)"))), h$2("div", { className: "dfy-field" }, h$2("label", { className: "dfy-label" }, "群聊访问策略"), h$2("select", {
				className: "dfy-select",
				value: cfg.access.groupMode,
				onChange: (e) => setCfg({
					...cfg,
					access: {
						...cfg.access,
						groupMode: e.target.value
					}
				})
			}, h$2("option", { value: "open" }, "允许所有群 (open)"), h$2("option", { value: "allowlist" }, "仅白名单群 (allowlist)"), h$2("option", { value: "disabled" }, "禁用群聊 (disabled)"))), cfg.access.c2cMode === "allowlist" ? h$2("div", { className: "dfy-field" }, h$2("label", { className: "dfy-label" }, "私聊白名单 OpenID（每行一个）"), h$2("textarea", {
				rows: 3,
				className: "dfy-textarea",
				value: cfg.access.c2cAllow.join("\n"),
				onChange: (e) => setCfg({
					...cfg,
					access: {
						...cfg.access,
						c2cAllow: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean)
					}
				})
			})) : null, cfg.access.groupMode === "allowlist" ? h$2("div", { className: "dfy-field" }, h$2("label", { className: "dfy-label" }, "群聊白名单 Group OpenID（每行一个）"), h$2("textarea", {
				rows: 3,
				className: "dfy-textarea",
				value: cfg.access.groupAllow.join("\n"),
				onChange: (e) => setCfg({
					...cfg,
					access: {
						...cfg.access,
						groupAllow: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean)
					}
				})
			})) : null, h$2(ModelSelect, {
				label: "QQ 主对话模型",
				provider: cfg.provider || "",
				model: cfg.model || "",
				models: props.models ?? [],
				defaultModel: props.defaultModel,
				currentReasoningEffort: cfg.reasoningEffort || "",
				onReasoningEffortChange: (effort) => setCfg((prev) => prev ? {
					...prev,
					reasoningEffort: effort
				} : prev),
				onChange: (provider, model) => setCfg((prev) => prev ? {
					...prev,
					provider,
					model
				} : prev)
			}), h$2(ReasoningEffortSelect, {
				label: "QQ 主对话思考等级",
				provider: cfg.provider || "",
				model: cfg.model || "",
				reasoningEffort: cfg.reasoningEffort || "",
				models: props.models ?? [],
				defaultModel: props.defaultModel,
				onChange: (effort) => setCfg((prev) => prev ? {
					...prev,
					reasoningEffort: effort
				} : prev)
			}), h$2("div", { className: "dfy-field" }, h$2("label", { className: "dfy-label" }, "Agent 预设"), h$2("select", {
				className: "dfy-select",
				value: cfg.preset || "",
				onChange: (e) => setCfg({
					...cfg,
					preset: e.target.value
				})
			}, h$2("option", { value: "" }, "自动（跟随宿主默认预设）"), cfg.preset && !(props.presets ?? []).some((p) => p.id === cfg.preset) ? h$2("option", { value: cfg.preset }, `${cfg.preset}（当前）`) : null, (props.presets ?? []).map((p) => h$2("option", {
				key: p.id,
				value: p.id
			}, p.name && p.name !== p.id ? `${p.name} (${p.id})` : p.id))))), h$2(SwitchControl, {
				title: "启用辅助视觉识图模型",
				description: "当主对话模型不支持直接看图时，自动调用视觉模型查看 QQ 图片",
				checked: cfg.vision.enabled,
				onChange: (checked) => setCfg({
					...cfg,
					vision: {
						...cfg.vision,
						enabled: checked
					}
				})
			}), h$2(ModelSelect, {
				label: "辅助识图模型",
				provider: cfg.vision.provider || "",
				model: cfg.vision.model || "",
				models: props.models ?? [],
				autoLabel: "自动选择支持看图的模型（留空自动发现）",
				imageOnlyHint: true,
				onChange: (provider, model) => setCfg({
					...cfg,
					vision: {
						...cfg.vision,
						provider,
						model
					}
				})
			}), h$2("div", { className: "dfy-between" }, h$2("button", {
				type: "button",
				className: "dfy-btn dfy-btn-primary",
				disabled: busy,
				onClick: () => void savePatch(cfg)
			}, "保存 QQ 策略配置"), msg ? h$2("span", {
				className: "dfy-hint",
				style: { color: "#059669" }
			}, msg) : null, err ? h$2("span", {
				className: "dfy-hint",
				style: { color: "#dc2626" }
			}, err) : null));
		}
		// src/client/companion-panel.ts
		const MIMO_TTS_MODEL_OPTIONS = ["mimo-v2.5-tts", "mimo-v2-tts"];
		const MINIMAX_TTS_MODEL_OPTIONS = [
			"speech-2.8-hd",
			"speech-2.8-turbo",
			"speech-2.6-hd",
			"speech-2.6-turbo",
			"speech-02-hd",
			"speech-02-turbo"
		];
		const SPEECH_SPEED_OPTIONS = [
			.75,
			.9,
			1,
			1.1,
			1.25,
			1.5,
			1.75,
			2
		];
		const h$1 = react.default.createElement;
		const TABS = [
			{
				id: "identity",
				label: "人设与形象"
			},
			{
				id: "memory",
				label: "记忆与关系"
			},
			{
				id: "life",
				label: "自主生活"
			},
			{
				id: "memes",
				label: "表情包"
			},
			{
				id: "speech",
				label: "语音"
			},
			{
				id: "creative",
				label: "生图与网页"
			},
			{
				id: "qq",
				label: "QQ 绑定与会话"
			},
			{
				id: "security",
				label: "权限与安全"
			},
			{
				id: "backup",
				label: "数据与备份"
			}
		];
		const KIND_LABELS = {
			fact: "事实",
			preference: "偏好",
			promise: "约定",
			experience: "经历",
			self_note: "随记"
		};
		function CompanionPanel() {
			const [tab, setTab] = (0, react.useState)("identity");
			const [data, setData] = (0, react.useState)(null);
			const [notice, setNotice] = (0, react.useState)("");
			const [error, setError] = (0, react.useState)("");
			const [busy, setBusy] = (0, react.useState)(false);
			const [photoDataUrl, setPhotoDataUrl] = (0, react.useState)("");
			const [photoDesc, setPhotoDesc] = (0, react.useState)("");
			const [people, setPeople] = (0, react.useState)([]);
			const [memories, setMemories] = (0, react.useState)([]);
			const [episodes, setEpisodes] = (0, react.useState)([]);
			const [memQuery, setMemQuery] = (0, react.useState)("");
			const [newMemContent, setNewMemContent] = (0, react.useState)("");
			const [newMemKind, setNewMemKind] = (0, react.useState)("fact");
			const [mergeTargetId, setMergeTargetId] = (0, react.useState)("");
			const [mergeSourceId, setMergeSourceId] = (0, react.useState)("");
			const [memes, setMemes] = (0, react.useState)([]);
			const [memeTagFilter, setMemeTagFilter] = (0, react.useState)("");
			const [newMemeTag, setNewMemeTag] = (0, react.useState)("happy");
			const [newMemeCaption, setNewMemeCaption] = (0, react.useState)("");
			const [apiKeys, setApiKeys] = (0, react.useState)({
				mimo: "",
				minimax: "",
				cloudflare: "",
				apimart: ""
			});
			const [ttsPreviewText, setTtsPreviewText] = (0, react.useState)("你好呀，今天过得怎么样？");
			const [ttsAudioUrl, setTtsAudioUrl] = (0, react.useState)("");
			const [images, setImages] = (0, react.useState)([]);
			const [imgTestPrompt, setImgTestPrompt] = (0, react.useState)("一只橘猫坐在阳光木桌上，温暖治愈，细腻光影");
			const [imgTestSelfPortrait, setImgTestSelfPortrait] = (0, react.useState)(false);
			const [deployments, setDeployments] = (0, react.useState)([]);
			const [selectedAdminFriend, setSelectedAdminFriend] = (0, react.useState)("");
			const [manualAdminOpenId, setManualAdminOpenId] = (0, react.useState)("");
			const [aliasDrafts, setAliasDrafts] = (0, react.useState)({});
			const [backupPass, setBackupPass] = (0, react.useState)("");
			const [backupInfo, setBackupInfo] = (0, react.useState)("");
			const [clearOpts, setClearOpts] = (0, react.useState)({
				conversations: true,
				knowledge: true,
				people: true,
				mediaCache: true
			});
			const [confirmClear, setConfirmClear] = (0, react.useState)(false);
			(0, react.useEffect)(() => {
				ensureCompanionStyles();
			}, []);
			const flash = (msg) => {
				setError("");
				setNotice(msg);
			};
			const refreshState = async () => {
				try {
					const next = await apiJson("state");
					setData(next);
					const aliases = {};
					for (const c of next.conversations) aliases[c.target] = c.alias || "";
					setAliasDrafts(aliases);
				} catch (e) {
					setError(e instanceof Error ? e.message : "加载状态失败");
				}
			};
			const refreshPhoto = async () => {
				try {
					const p = await apiJson("persona-photo");
					setPhotoDataUrl(p.dataUrl || "");
					setPhotoDesc(p.description || "");
				} catch {}
			};
			const refreshMemoryData = async (q = memQuery) => {
				const [p, m, ep] = await Promise.all([
					apiJson("people"),
					apiJson(q ? `memories?query=${encodeURIComponent(q)}` : "memories"),
					apiJson("episodes")
				]);
				setPeople(p.people);
				setMemories(m.memories);
				setEpisodes(ep.episodes);
			};
			const refreshMemes = async () => {
				const res = await apiJson(memeTagFilter ? `memes?tag=${encodeURIComponent(memeTagFilter)}` : "memes");
				setMemes(res.memes);
			};
			const refreshCreative = async () => {
				const [imgRes, depRes] = await Promise.all([apiJson("images"), apiJson("deployments")]);
				setImages(imgRes.items);
				setDeployments(depRes.items);
			};
			(0, react.useEffect)(() => {
				refreshState();
				refreshPhoto();
			}, []);
			(0, react.useEffect)(() => {
				if (tab === "memory") refreshMemoryData();
				else if (tab === "memes") refreshMemes();
				else if (tab === "creative") refreshCreative();
			}, [tab]);
			(0, react.useEffect)(() => {
				if (tab !== "life" || !data?.life.running) return;
				const timer = setInterval(() => {
					refreshState();
				}, 2500);
				return () => clearInterval(timer);
			}, [tab, data?.life.running]);
			if (!data) return h$1("div", { className: "dfy-root" }, h$1("div", { className: "dfy-card" }, h$1("span", { className: "dfy-hint" }, error || "正在加载大肥鱼控制台...")));
			const peopleCount = data.memoryStats?.people ?? data.memoryStats?.peopleCount ?? 0;
			const memoryCount = data.memoryStats?.memories ?? data.memoryStats?.memoryCount ?? 0;
			const episodeCount = data.memoryStats?.episodes ?? data.memoryStats?.episodeCount ?? 0;
			const pendingTurnsCount = data.memoryStats?.pendingTurns ?? 0;
			const patchSettings = async (patch, successMsg = "设置已保存") => {
				setBusy(true);
				try {
					await apiJson("settings", {
						method: "PATCH",
						body: { patch }
					});
					await refreshState();
					flash(successMsg);
				} catch (e) {
					setError(e instanceof Error ? e.message : "保存设置失败");
				} finally {
					setBusy(false);
				}
			};
			const saveCredential = async (provider, value) => {
				setBusy(true);
				try {
					await apiJson("credential", {
						method: "POST",
						body: {
							provider,
							value
						}
					});
					setApiKeys({
						...apiKeys,
						[provider]: ""
					});
					await refreshState();
					flash(`${provider} 密钥已更新`);
				} catch (e) {
					setError(e instanceof Error ? e.message : "保存密钥失败");
				} finally {
					setBusy(false);
				}
			};
			const renderIdentityTab = () => h$1("div", { style: {
				display: "flex",
				flexDirection: "column",
				gap: "14px"
			} }, h$1("div", { className: "dfy-card" }, h$1("div", { className: "dfy-card-head" }, h$1("div", null, h$1("h3", { className: "dfy-card-title" }, "角色身份与性格"), h$1("p", { className: "dfy-card-desc" }, "全部 QQ 私聊、群聊与自主生活共享同一份纯净人格")), h$1("span", { className: "dfy-badge dfy-badge-brand" }, `版本 r${data.identity.revision}`)), h$1("div", { className: "dfy-grid-2" }, h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "昵称"), h$1("input", {
				type: "text",
				className: "dfy-input",
				placeholder: "例如：小鲸鱼",
				value: data.identity.name,
				onChange: (e) => setData({
					...data,
					identity: {
						...data.identity,
						name: e.target.value
					}
				})
			})), h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "当前心情"), h$1("input", {
				type: "text",
				className: "dfy-input",
				placeholder: "例如：挺放松的，正刷着消息看看有什么新鲜事",
				value: data.identity.mood,
				onChange: (e) => setData({
					...data,
					identity: {
						...data.identity,
						mood: e.target.value
					}
				})
			}))), h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "人设背景与性格特点"), h$1("textarea", {
				rows: 4,
				className: "dfy-textarea",
				placeholder: "描述角色的背景、脾气、喜好与相处方式",
				value: data.identity.persona,
				onChange: (e) => setData({
					...data,
					identity: {
						...data.identity,
						persona: e.target.value
					}
				})
			})), h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "说话风格与口癖"), h$1("textarea", {
				rows: 3,
				className: "dfy-textarea",
				placeholder: "决定在 QQ 里的语言风格，支持用 ||| 分句发多条气泡",
				value: data.identity.speakingStyle,
				onChange: (e) => setData({
					...data,
					identity: {
						...data.identity,
						speakingStyle: e.target.value
					}
				})
			})), h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "最近在想 / 关注的事情"), h$1("input", {
				type: "text",
				className: "dfy-input",
				placeholder: "可选：当前挂念的话题或小心思",
				value: data.identity.currentFocus,
				onChange: (e) => setData({
					...data,
					identity: {
						...data.identity,
						currentFocus: e.target.value
					}
				})
			})), h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "日常小习惯（每行一条）"), h$1("textarea", {
				rows: 3,
				className: "dfy-textarea",
				placeholder: "例如：先说出第一反应，不长篇大论",
				value: data.identity.habits.join("\n"),
				onChange: (e) => setData({
					...data,
					identity: {
						...data.identity,
						habits: e.target.value.split("\n")
					}
				})
			})), h$1("div", { className: "dfy-between" }, h$1("div", { className: "dfy-row" }, h$1("button", {
				type: "button",
				className: "dfy-btn dfy-btn-primary",
				disabled: busy,
				onClick: async () => {
					setBusy(true);
					try {
						await apiJson("identity", {
							method: "PUT",
							body: {
								...data.identity,
								habits: data.identity.habits.map((s) => s.trim()).filter(Boolean),
								expectedRevision: data.identity.revision
							}
						});
						await refreshState();
						flash("人设已保存并立即同步到全部对话");
					} catch (e) {
						setError(e instanceof Error ? e.message : "保存失败");
					} finally {
						setBusy(false);
					}
				}
			}, "保存人设"), h$1("button", {
				type: "button",
				className: "dfy-btn dfy-btn-secondary",
				disabled: busy,
				onClick: async () => {
					setBusy(true);
					try {
						await apiJson("identity/reset", {
							method: "POST",
							body: { expectedRevision: data.identity.revision }
						});
						await refreshState();
						flash("已恢复默认小鲸鱼人设");
					} finally {
						setBusy(false);
					}
				}
			}, "恢复默认设定")))), h$1("div", { className: "dfy-card" }, h$1("div", { className: "dfy-card-head" }, h$1("div", null, h$1("h3", { className: "dfy-card-title" }, "统一形象参考图"), h$1("p", { className: "dfy-card-desc" }, "用于自画像生图时保持人物发色、瞳色与穿搭一致")), h$1("span", { className: photoDataUrl ? "dfy-badge dfy-badge-ok" : "dfy-badge" }, photoDataUrl ? "已配置形象图" : "未上传")), h$1("div", { style: {
				display: "flex",
				gap: "16px",
				alignItems: "flex-start",
				flexWrap: "wrap"
			} }, h$1("div", { className: "dfy-photo-box" }, photoDataUrl ? h$1("img", {
				src: photoDataUrl,
				alt: "形象参考图"
			}) : "暂未上传形象参考图"), h$1("div", { style: {
				flex: 1,
				minWidth: "240px",
				display: "flex",
				flexDirection: "column",
				gap: "10px"
			} }, h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "外观描述"), h$1("input", {
				type: "text",
				className: "dfy-input",
				placeholder: "例如：蓝白渐变短发、深蓝瞳孔、浅蓝连衣裙带鲸尾发饰",
				value: photoDesc,
				onChange: (e) => setPhotoDesc(e.target.value)
			})), h$1("div", { className: "dfy-row" }, h$1("label", { className: "dfy-btn dfy-btn-secondary dfy-file-label" }, "选择图片上传", h$1("input", {
				type: "file",
				accept: "image/png,image/jpeg,image/webp,image/gif",
				onChange: async (e) => {
					const file = e.target.files?.[0];
					if (!file) return;
					await apiJson("persona-photo", {
						method: "POST",
						body: {
							dataBase64: await fileToBase64(file),
							fileName: file.name,
							description: photoDesc
						}
					});
					await refreshPhoto();
					flash("形象参考图已上传");
				}
			})), h$1("button", {
				type: "button",
				className: "dfy-btn dfy-btn-primary",
				onClick: async () => {
					await apiJson("persona-photo", {
						method: "POST",
						body: { description: photoDesc }
					});
					await refreshPhoto();
					flash("外观描述已保存");
				}
			}, "保存描述"), photoDataUrl ? h$1("button", {
				type: "button",
				className: "dfy-btn dfy-btn-danger",
				onClick: async () => {
					await apiJson("persona-photo", { method: "DELETE" });
					await refreshPhoto();
					flash("已移除形象图");
				}
			}, "移除图片") : null)))));
			const renderMemoryTab = () => h$1("div", { style: {
				display: "flex",
				flexDirection: "column",
				gap: "14px"
			} }, h$1("div", { className: "dfy-stats" }, h$1("div", { className: "dfy-stat" }, h$1("div", { className: "dfy-stat-val" }, String(peopleCount)), h$1("div", { className: "dfy-stat-lbl" }, "认识的人物")), h$1("div", { className: "dfy-stat" }, h$1("div", { className: "dfy-stat-val" }, String(memoryCount)), h$1("div", { className: "dfy-stat-lbl" }, "长期记忆条数")), h$1("div", { className: "dfy-stat" }, h$1("div", { className: "dfy-stat-val" }, String(episodeCount)), h$1("div", { className: "dfy-stat-lbl" }, "跨会话情节片段")), h$1("div", { className: "dfy-stat" }, h$1("div", { className: "dfy-stat-val" }, String(pendingTurnsCount)), h$1("div", { className: "dfy-stat-lbl" }, "待后台蒸馏回合"))), h$1("div", { className: "dfy-card" }, h$1("div", { className: "dfy-card-head" }, h$1("div", null, h$1("h3", { className: "dfy-card-title" }, "混合记忆引擎与隐私边界"), h$1("p", { className: "dfy-card-desc" }, "即时跨对话记录情节，并在空闲防抖后由轻量模型提炼事实、约定与印象")), h$1("button", {
				type: "button",
				className: "dfy-btn dfy-btn-secondary",
				disabled: busy,
				onClick: async () => {
					setBusy(true);
					try {
						await apiJson("memory/distill", {
							method: "POST",
							body: {}
						});
						await refreshState();
						await refreshMemoryData();
						flash("已完成待蒸馏对话提炼");
					} finally {
						setBusy(false);
					}
				}
			}, "立即蒸馏全部待整理对话")), h$1(SwitchControl, {
				title: "启用统一跨对话记忆",
				description: "在每次私聊、群聊及自主生活前自动检索相关人物与长期记忆",
				checked: data.settings.memory.enabled,
				onChange: (checked) => void patchSettings({ memory: { enabled: checked } })
			}), h$1(SwitchControl, {
				title: "后台自动蒸馏长期记忆",
				description: "每轮聊完自动缓冲并防抖归纳记忆；关闭后仍可通过手动按钮整理",
				checked: data.settings.memory.autoDistill,
				onChange: (checked) => void patchSettings({ memory: { autoDistill: checked } })
			}), h$1(SwitchControl, {
				title: "允许跨私聊提及他人隐私",
				description: "关闭时（推荐），私聊中得知的个人隐私只对本人可见，不会泄露到其他私聊或群里",
				checked: data.settings.memory.sharePrivateAcrossChats,
				onChange: (checked) => void patchSettings({ memory: { sharePrivateAcrossChats: checked } })
			}), h$1("div", { style: {
				display: "grid",
				gridTemplateColumns: "1fr 1fr auto",
				gap: "10px",
				alignItems: "end"
			} }, h$1(ModelSelect, {
				label: "记忆蒸馏总结模型（留空自动跟随默认）",
				provider: data.settings.memory.distillProvider,
				model: data.settings.memory.distillModel,
				models: data.models,
				defaultModel: data.defaultModel,
				currentReasoningEffort: data.settings.memory.distillReasoningEffort || "",
				onReasoningEffortChange: (effort) => setData((prev) => prev ? {
					...prev,
					settings: {
						...prev.settings,
						memory: {
							...prev.settings.memory,
							distillReasoningEffort: effort
						}
					}
				} : prev),
				onChange: (provider, model) => setData((prev) => prev ? {
					...prev,
					settings: {
						...prev.settings,
						memory: {
							...prev.settings.memory,
							distillProvider: provider,
							distillModel: model
						}
					}
				} : prev)
			}), h$1(ReasoningEffortSelect, {
				label: "蒸馏模型思考等级",
				provider: data.settings.memory.distillProvider,
				model: data.settings.memory.distillModel,
				reasoningEffort: data.settings.memory.distillReasoningEffort || "",
				models: data.models,
				defaultModel: data.defaultModel,
				onChange: (effort) => setData((prev) => prev ? {
					...prev,
					settings: {
						...prev.settings,
						memory: {
							...prev.settings.memory,
							distillReasoningEffort: effort
						}
					}
				} : prev)
			}), h$1("button", {
				type: "button",
				className: "dfy-btn dfy-btn-primary",
				onClick: () => void patchSettings({ memory: {
					distillProvider: data.settings.memory.distillProvider,
					distillModel: data.settings.memory.distillModel,
					distillReasoningEffort: data.settings.memory.distillReasoningEffort || ""
				} })
			}, "保存模型"))), h$1("div", { className: "dfy-card" }, h$1("h3", { className: "dfy-card-title" }, "检索与手动维护长期记忆"), h$1("div", { className: "dfy-row" }, h$1("input", {
				type: "text",
				className: "dfy-input",
				style: { flex: 1 },
				placeholder: "按中文关键词搜索记忆（如：咖啡、周五、约定）...",
				value: memQuery,
				onChange: (e) => setMemQuery(e.target.value)
			}), h$1("button", {
				type: "button",
				className: "dfy-btn dfy-btn-secondary",
				onClick: () => void refreshMemoryData(memQuery)
			}, "搜索")), h$1("div", { className: "dfy-row" }, h$1("select", {
				className: "dfy-select",
				style: { width: "132px" },
				value: newMemKind,
				onChange: (e) => setNewMemKind(e.target.value)
			}, h$1("option", { value: "fact" }, "事实 (fact)"), h$1("option", { value: "preference" }, "偏好 (preference)"), h$1("option", { value: "promise" }, "约定 (promise)"), h$1("option", { value: "experience" }, "经历 (experience)"), h$1("option", { value: "self_note" }, "随记 (self_note)")), h$1("input", {
				type: "text",
				className: "dfy-input",
				style: { flex: 1 },
				placeholder: "手动添加一条全对话通用的长期记忆...",
				value: newMemContent,
				onChange: (e) => setNewMemContent(e.target.value)
			}), h$1("button", {
				type: "button",
				className: "dfy-btn dfy-btn-primary",
				onClick: async () => {
					if (!newMemContent.trim()) return;
					await apiJson("memories", {
						method: "POST",
						body: {
							kind: newMemKind,
							content: newMemContent,
							audience: "shared",
							importance: 4
						}
					});
					setNewMemContent("");
					await refreshMemoryData();
					await refreshState();
					flash("已写入长期记忆");
				}
			}, "添加记忆")), memories.length === 0 ? h$1("div", { className: "dfy-hint" }, "暂无匹配的长期记忆") : h$1("div", { className: "dfy-list" }, memories.map((m) => h$1("div", {
				key: m.id,
				className: "dfy-list-item"
			}, h$1("div", { style: {
				flex: 1,
				minWidth: 0,
				display: "flex",
				flexDirection: "column",
				gap: "4px"
			} }, h$1("div", { className: "dfy-row" }, h$1("span", { className: "dfy-badge dfy-badge-brand" }, KIND_LABELS[m.kind] || m.kind), h$1("span", { className: "dfy-badge" }, m.audience === "shared" ? "全局共享" : m.audience), m.pinned ? h$1("span", { className: "dfy-badge dfy-badge-ok" }, "已置顶") : null), h$1("div", { style: {
				fontSize: "13px",
				wordBreak: "break-word"
			} }, m.content)), h$1("div", {
				className: "dfy-row",
				style: { flexShrink: 0 }
			}, h$1("button", {
				type: "button",
				className: "dfy-btn dfy-btn-secondary dfy-btn-sm",
				onClick: async () => {
					await apiJson(`memories/${encodeURIComponent(m.id)}`, {
						method: "PATCH",
						body: { pinned: !m.pinned }
					});
					await refreshMemoryData();
				}
			}, m.pinned ? "取消置顶" : "置顶"), h$1("button", {
				type: "button",
				className: "dfy-btn dfy-btn-danger dfy-btn-sm",
				onClick: async () => {
					await apiJson(`memories/${encodeURIComponent(m.id)}`, { method: "DELETE" });
					await refreshMemoryData();
					await refreshState();
				}
			}, "遗忘")))))), h$1("div", { className: "dfy-card" }, h$1("div", null, h$1("h3", { className: "dfy-card-title" }, "人物档案与多端身份关联"), h$1("p", { className: "dfy-card-desc" }, "如果同一位朋友在群聊和私聊里的 OpenID 不同，可在此把它们合并到同一人名下")), h$1("div", { style: {
				display: "grid",
				gridTemplateColumns: "1fr 1fr auto",
				gap: "8px"
			} }, h$1("select", {
				className: "dfy-select",
				value: mergeTargetId,
				onChange: (e) => setMergeTargetId(e.target.value)
			}, h$1("option", { value: "" }, "选择保留的主档案..."), people.map((p) => h$1("option", {
				key: p.id,
				value: p.id
			}, `${p.displayName} (${p.id})`))), h$1("select", {
				className: "dfy-select",
				value: mergeSourceId,
				onChange: (e) => setMergeSourceId(e.target.value)
			}, h$1("option", { value: "" }, "选择要并入的重复档案..."), people.map((p) => h$1("option", {
				key: p.id,
				value: p.id
			}, `${p.displayName} (${p.id})`))), h$1("button", {
				type: "button",
				className: "dfy-btn dfy-btn-secondary",
				onClick: async () => {
					if (!mergeTargetId || !mergeSourceId) return;
					await apiJson("people/merge", {
						method: "POST",
						body: {
							targetId: mergeTargetId,
							sourceId: mergeSourceId
						}
					});
					setMergeSourceId("");
					await refreshMemoryData();
					await refreshState();
					flash("人物身份已关联合并");
				}
			}, "合并同一人")), people.length === 0 ? h$1("div", { className: "dfy-hint" }, "还没有记录任何人物，开始聊天后会自动建立档案") : h$1("div", { className: "dfy-list" }, people.map((p) => h$1("div", {
				key: p.id,
				className: "dfy-list-item"
			}, h$1("div", null, h$1("div", { className: "dfy-row" }, h$1("strong", null, p.displayName), h$1("span", { className: "dfy-badge" }, p.relationship || "朋友"), h$1("span", { className: "dfy-hint" }, `关联身份 ${p.identities?.length ?? 1} 个`)), h$1("div", {
				className: "dfy-hint",
				style: { marginTop: "3px" }
			}, p.impression || "暂无印象评价")))))), episodes.length > 0 ? h$1("div", { className: "dfy-card" }, h$1("h3", { className: "dfy-card-title" }, "最近对话情节流"), h$1("div", { className: "dfy-list" }, episodes.slice(0, 15).map((ep) => h$1("div", {
				key: ep.id,
				className: "dfy-list-item"
			}, h$1("div", { style: { flex: 1 } }, h$1("span", {
				className: "dfy-badge",
				style: { marginRight: "8px" }
			}, ep.conversationLabel), h$1("span", null, ep.summary)), h$1("button", {
				type: "button",
				className: "dfy-btn dfy-btn-danger dfy-btn-sm",
				onClick: async () => {
					await apiJson(`episodes/${encodeURIComponent(ep.id)}`, { method: "DELETE" });
					await refreshMemoryData();
					await refreshState();
				}
			}, "移除"))))) : null, h$1("div", { className: "dfy-card" }, h$1("div", { className: "dfy-card-head" }, h$1("div", null, h$1("h3", { className: "dfy-card-title" }, "会话翻篇交接备忘（防失忆上下文）"), h$1("p", { className: "dfy-card-desc" }, "每次定时或手动新开对话前，会把重点提炼到这里并在新会话开头自然衔接")), h$1("span", { className: "dfy-badge dfy-badge-brand" }, `${(data.handovers ?? []).length} 份`)), !(data.handovers ?? []).length ? h$1("div", { className: "dfy-hint" }, "暂无交接备忘；群聊或私聊触发翻篇后会在此保留最新衔接重点") : h$1("div", { className: "dfy-list" }, (data.handovers ?? []).map((ho) => h$1("div", {
				key: ho.conversationKey,
				className: "dfy-list-item"
			}, h$1("div", { style: {
				flex: 1,
				minWidth: 0,
				display: "flex",
				flexDirection: "column",
				gap: "4px"
			} }, h$1("div", { className: "dfy-row" }, h$1("strong", null, ho.conversationLabel), h$1("span", { className: "dfy-badge" }, ho.scope === "group" ? "群聊" : "私聊"), h$1("span", { className: "dfy-hint" }, new Date(ho.rotatedAt).toLocaleString("zh-CN"))), ho.summary ? h$1("div", { style: {
				fontSize: "13px",
				wordBreak: "break-word"
			} }, ho.summary) : null, ho.ongoingTopics.length ? h$1("div", { className: "dfy-row" }, ho.ongoingTopics.map((t) => h$1("span", {
				key: t,
				className: "dfy-badge dfy-badge-brand"
			}, t))) : null, ho.openLoops.length ? h$1("div", { className: "dfy-hint" }, `待跟进：${ho.openLoops.join("；")}`) : null), h$1("button", {
				type: "button",
				className: "dfy-btn dfy-btn-danger dfy-btn-sm",
				disabled: busy,
				onClick: async () => {
					await apiJson(`handovers/${encodeURIComponent(ho.conversationKey)}`, { method: "DELETE" });
					await refreshState();
					flash("已清除该会话的交接备忘");
				}
			}, "清除"))))));
			const renderLifeTab = () => h$1("div", { className: "dfy-card" }, h$1("div", { className: "dfy-card-head" }, h$1("div", null, h$1("h3", { className: "dfy-card-title" }, "自主生活状态与节律"), h$1("p", { className: "dfy-card-desc" }, "在独立的纯净会话中自由思考、搜索逛网页、整理心情并按白名单主动问候")), h$1("span", { className: data.life.running ? "dfy-badge dfy-badge-brand" : data.life.enabled ? "dfy-badge dfy-badge-ok" : "dfy-badge" }, data.life.running ? "活动中" : data.life.enabled ? "待唤醒" : "已关闭")), h$1("div", { className: "dfy-list-item" }, h$1("div", { style: {
				display: "flex",
				flexDirection: "column",
				gap: "4px"
			} }, h$1("div", null, `上次活动：${data.life.summary || "暂无记录"}`), data.life.focus ? h$1("div", { className: "dfy-hint" }, `当前关注：${data.life.focus}`) : null, h$1("div", { className: "dfy-hint" }, `下次唤醒缘由：${data.life.nextWakeReason || "按常规节奏休息后再看"}`)), h$1("div", {
				className: "dfy-row",
				style: { flexShrink: 0 }
			}, h$1("button", {
				type: "button",
				className: "dfy-btn dfy-btn-primary dfy-btn-sm",
				disabled: busy || data.life.running,
				onClick: async () => {
					setBusy(true);
					try {
						const res = await apiJson("life/wake", {
							method: "POST",
							body: { reason: "管理后台手动唤醒" }
						});
						await refreshState();
						if (!res.started) setError(res.reason || "唤醒自主生活失败");
						else flash("已唤醒自主生活，正在活动中...");
					} catch (e) {
						setError(e instanceof Error ? e.message : "唤醒自主生活失败");
					} finally {
						setBusy(false);
					}
				}
			}, data.life.running ? "活动中..." : "立即唤醒"), h$1("button", {
				type: "button",
				className: "dfy-btn dfy-btn-secondary dfy-btn-sm",
				disabled: busy,
				onClick: async () => {
					await apiJson("life/cancel", {
						method: "POST",
						body: {}
					});
					await refreshState();
					flash("已暂停当前自主生活任务");
				}
			}, "停止当前任务"))), data.life.error ? h$1("div", { className: "dfy-toast dfy-toast-err" }, h$1("span", null, `最近执行异常：${data.life.error}`)) : null, h$1(SwitchControl, {
				title: "启用自主生活模式",
				description: "大肥鱼会在休息间隙定时醒来做自己的事，所有经历自动写入统一记忆库",
				checked: data.settings.life.enabled,
				onChange: (checked) => void patchSettings({ life: { enabled: checked } })
			}), h$1(SwitchControl, {
				title: "自主生活高权限模式（完全权限）",
				description: "开启后自主生活默认以完全权限运行，可调用已安装插件（如云手机/Android）、命令行、工作区文件与子代理；仍禁止直接修改敏感插件配置",
				checked: data.settings.life.fullAccess !== false,
				onChange: (checked) => void patchSettings({ life: { fullAccess: checked } })
			}), h$1(SwitchControl, {
				title: "允许主动给 QQ 好友/群发消息",
				description: "受限于下方的可联系对象、每日次数上限与安静时段",
				checked: data.settings.life.allowContact,
				onChange: (checked) => void patchSettings({ life: { allowContact: checked } })
			}), h$1(SwitchControl, {
				title: "默认允许主动联系全部聊过的对象（私聊 / 群聊 / 群内 @ 成员）",
				description: "自动获取所有聊过天的私聊好友、群聊和群内发言成员；可在下方按需单独排除某位对象",
				checked: data.settings.life.contactAllKnown,
				onChange: (checked) => void patchSettings({ life: { contactAllKnown: checked } })
			}), h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "个人兴趣与空闲探索方向"), h$1("textarea", {
				rows: 3,
				className: "dfy-textarea",
				value: data.settings.life.interests,
				onChange: (e) => setData({
					...data,
					settings: {
						...data.settings,
						life: {
							...data.settings.life,
							interests: e.target.value
						}
					}
				})
			})), h$1("div", { className: "dfy-grid-2" }, h$1(ModelSelect, {
				label: "自主生活模型（留空自动跟随默认）",
				provider: data.settings.life.provider,
				model: data.settings.life.model,
				models: data.models,
				defaultModel: data.defaultModel,
				currentReasoningEffort: data.settings.life.reasoningEffort || "",
				onReasoningEffortChange: (effort) => setData((prev) => prev ? {
					...prev,
					settings: {
						...prev.settings,
						life: {
							...prev.settings.life,
							reasoningEffort: effort
						}
					}
				} : prev),
				onChange: (provider, model) => setData((prev) => prev ? {
					...prev,
					settings: {
						...prev.settings,
						life: {
							...prev.settings.life,
							provider,
							model
						}
					}
				} : prev)
			}), h$1(ReasoningEffortSelect, {
				label: "自主生活思考等级",
				provider: data.settings.life.provider,
				model: data.settings.life.model,
				reasoningEffort: data.settings.life.reasoningEffort || "",
				models: data.models,
				defaultModel: data.defaultModel,
				onChange: (effort) => setData((prev) => prev ? {
					...prev,
					settings: {
						...prev.settings,
						life: {
							...prev.settings.life,
							reasoningEffort: effort
						}
					}
				} : prev)
			}), h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "自主生活 Agent 预设"), h$1("select", {
				className: "dfy-select",
				value: data.settings.life.preset,
				onChange: (e) => setData({
					...data,
					settings: {
						...data.settings,
						life: {
							...data.settings.life,
							preset: e.target.value
						}
					}
				})
			}, h$1("option", { value: "" }, "默认预设（跟随宿主默认）"), data.settings.life.preset && !data.presets.some((p) => p.id === data.settings.life.preset) ? h$1("option", { value: data.settings.life.preset }, `${data.settings.life.preset}（当前）`) : null, data.presets.map((p) => h$1("option", {
				key: p.id,
				value: p.id
			}, p.name && p.name !== p.id ? `${p.name} (${p.id})` : p.id))))), h$1("div", { className: "dfy-field" }, h$1("div", {
				className: "dfy-row",
				style: { justifyContent: "space-between" }
			}, h$1("label", { className: "dfy-label" }, "自动发现的聊天对象（私聊 · 群聊 · 群内 @ 成员）"), h$1("span", { className: "dfy-badge" }, `共 ${(data.contactCandidates ?? []).length} 个 · 可主动联系 ${(data.contactCandidates ?? []).filter((c) => c.lifeAllowed).length} 个`)), !(data.contactCandidates ?? []).length ? h$1("div", { className: "dfy-hint" }, "暂无聊天记录；收到私聊或群消息后会自动获取并默认允许主动联系。") : h$1("div", {
				className: "dfy-list",
				style: {
					maxHeight: "260px",
					overflowY: "auto"
				}
			}, (data.contactCandidates ?? []).map((item) => {
				const blocked = data.settings.life.blockedTargets.includes(item.target);
				const allowedExplicit = data.settings.life.targets.includes(item.target);
				const typeText = item.kind === "c2c" ? "私聊" : item.kind === "group" ? "群聊" : "群内 @";
				const typeBadgeClass = item.kind === "c2c" ? "dfy-badge dfy-badge-brand" : item.kind === "group" ? "dfy-badge dfy-badge-ok" : "dfy-badge";
				return h$1("div", {
					key: item.target,
					className: "dfy-list-item"
				}, h$1("div", { style: {
					flex: 1,
					minWidth: 0
				} }, h$1("div", { className: "dfy-row" }, h$1("span", { className: typeBadgeClass }, typeText), h$1("strong", null, item.label)), h$1("div", {
					className: "dfy-hint",
					style: {
						fontFamily: "monospace",
						wordBreak: "break-all"
					}
				}, item.target)), data.settings.life.contactAllKnown ? h$1("button", {
					type: "button",
					className: blocked ? "dfy-btn dfy-btn-secondary dfy-btn-sm" : "dfy-btn dfy-btn-danger dfy-btn-sm",
					disabled: busy,
					onClick: () => {
						const nextBlocked = blocked ? data.settings.life.blockedTargets.filter((t) => t !== item.target) : [.../* @__PURE__ */ new Set([...data.settings.life.blockedTargets, item.target])];
						patchSettings({ life: { blockedTargets: nextBlocked } }, blocked ? `已恢复联系 ${item.label}` : `已排除主动联系 ${item.label}`);
					}
				}, blocked ? "已排除（点击恢复）" : "允许联系（点击排除）") : h$1("button", {
					type: "button",
					className: allowedExplicit ? "dfy-btn dfy-btn-danger dfy-btn-sm" : "dfy-btn dfy-btn-primary dfy-btn-sm",
					disabled: busy,
					onClick: () => {
						const nextTargets = allowedExplicit ? data.settings.life.targets.filter((t) => t !== item.target) : [.../* @__PURE__ */ new Set([...data.settings.life.targets, item.target])];
						patchSettings({ life: { targets: nextTargets } }, allowedExplicit ? `已移除 ${item.label}` : `已允许联系 ${item.label}`);
					}
				}, allowedExplicit ? "已允许（点击移除）" : "未启用（点击允许）"));
			}))), h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "额外手动补充目标（可选，逗号分隔）"), h$1("input", {
				type: "text",
				className: "dfy-input",
				placeholder: "可选：如 c2c:openId、group:groupId 或 group:groupId@memberOpenId",
				value: data.settings.life.targets.join(", "),
				onChange: (e) => setData({
					...data,
					settings: {
						...data.settings,
						life: {
							...data.settings.life,
							targets: e.target.value.split(",").map((s) => s.trim()).filter(Boolean)
						}
					}
				})
			})), h$1("div", null, h$1("button", {
				type: "button",
				className: "dfy-btn dfy-btn-primary",
				onClick: () => void patchSettings({ life: {
					interests: data.settings.life.interests,
					targets: data.settings.life.targets,
					provider: data.settings.life.provider,
					model: data.settings.life.model,
					reasoningEffort: data.settings.life.reasoningEffort || "",
					preset: data.settings.life.preset
				} })
			}, "保存自主生活设定")));
			const renderMemesTab = () => h$1("div", { style: {
				display: "flex",
				flexDirection: "column",
				gap: "14px"
			} }, h$1("div", { className: "dfy-card" }, h$1("div", { className: "dfy-card-head" }, h$1("div", null, h$1("h3", { className: "dfy-card-title" }, "表情包图库"), h$1("p", { className: "dfy-card-desc" }, "内置 24 张小鲸鱼日常表情 + 跨会话共享的自学收藏图库")), h$1("span", { className: "dfy-badge dfy-badge-brand" }, `共 ${memes.length} 张`)), h$1("div", { className: "dfy-row" }, h$1("input", {
				type: "text",
				className: "dfy-input",
				style: { flex: 1 },
				placeholder: "按标签过滤（如 happy、daily、sad、shy）",
				value: memeTagFilter,
				onChange: (e) => setMemeTagFilter(e.target.value)
			}), h$1("button", {
				type: "button",
				className: "dfy-btn dfy-btn-secondary",
				onClick: () => void refreshMemes()
			}, "筛选"), h$1("a", {
				className: "dfy-btn dfy-btn-secondary",
				href: `${COMPANION_API_PATH}/memes/export-zip`,
				download: "feiyu-shared-memes.zip"
			}, "导出自藏 ZIP")), h$1("div", { className: "dfy-grid-2" }, h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "上传表情标签"), h$1("input", {
				type: "text",
				className: "dfy-input",
				value: newMemeTag,
				onChange: (e) => setNewMemeTag(e.target.value)
			})), h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "画面配文说明"), h$1("input", {
				type: "text",
				className: "dfy-input",
				placeholder: "帮助模型按语境搜索发送",
				value: newMemeCaption,
				onChange: (e) => setNewMemeCaption(e.target.value)
			}))), h$1("div", { className: "dfy-row" }, h$1("label", { className: "dfy-btn dfy-btn-primary dfy-file-label" }, "上传单张表情图", h$1("input", {
				type: "file",
				accept: "image/*",
				onChange: async (e) => {
					const file = e.target.files?.[0];
					if (!file) return;
					await apiJson("memes/upload", {
						method: "POST",
						body: {
							dataBase64: await fileToBase64(file),
							fileName: file.name,
							tag: newMemeTag,
							caption: newMemeCaption
						}
					});
					await refreshMemes();
					flash("表情包已上传到共享图库");
				}
			})), h$1("label", { className: "dfy-btn dfy-btn-secondary dfy-file-label" }, "从 ZIP 批量导入", h$1("input", {
				type: "file",
				accept: ".zip",
				onChange: async (e) => {
					const file = e.target.files?.[0];
					if (!file) return;
					const r = await apiJson("memes/import-zip", {
						method: "POST",
						body: {
							dataBase64: await fileToBase64(file),
							defaultTag: newMemeTag
						}
					});
					await refreshMemes();
					flash(`已从 ZIP 导入 ${r.imported} 张表情`);
				}
			}))), h$1("div", { className: "dfy-meme-grid" }, memes.slice(0, 60).map((m) => h$1("div", {
				key: m.id,
				className: "dfy-meme-card"
			}, h$1("img", {
				className: "dfy-meme-thumb",
				src: `${COMPANION_API_PATH}/media?path=${encodeURIComponent(m.filePath)}`,
				alt: m.caption || m.fileName
			}), h$1("div", { className: "dfy-between" }, h$1("span", { className: "dfy-badge" }, m.tag), m.source === "shared" ? h$1("span", { className: "dfy-badge dfy-badge-ok" }, "自藏") : null), h$1("div", {
				className: "dfy-hint",
				style: {
					overflow: "hidden",
					textOverflow: "ellipsis",
					whiteSpace: "nowrap"
				}
			}, m.caption || m.fileName), m.source === "shared" ? h$1("button", {
				type: "button",
				className: "dfy-btn dfy-btn-danger dfy-btn-sm",
				onClick: async () => {
					await apiJson(`memes/${encodeURIComponent(m.id)}`, { method: "DELETE" });
					await refreshMemes();
				}
			}, "删除") : null)))));
			const renderSpeechTab = () => {
				const activeProvider = data.settings.speech.provider;
				const activeCfg = data.settings.speech[activeProvider];
				const providerVoices = (data.voices ?? []).filter((v) => v.provider === activeProvider);
				const voiceGroups = /* @__PURE__ */ new Map();
				for (const v of providerVoices) {
					const grp = v.group || "预设音色";
					const arr = voiceGroups.get(grp) ?? [];
					arr.push(v);
					voiceGroups.set(grp, arr);
				}
				const isKnownPresetVoice = providerVoices.some((v) => v.id === activeCfg.voice);
				const ttsModelOptions = activeProvider === "minimax" ? MINIMAX_TTS_MODEL_OPTIONS : MIMO_TTS_MODEL_OPTIONS;
				const updateSpeechCfg = (patch) => setData({
					...data,
					settings: {
						...data.settings,
						speech: {
							...data.settings.speech,
							[activeProvider]: {
								...activeCfg,
								...patch
							}
						}
					}
				});
				return h$1("div", { className: "dfy-card" }, h$1("div", { className: "dfy-card-head" }, h$1("div", null, h$1("h3", { className: "dfy-card-title" }, "语音合成 (TTS) 与入站语音转写 (ASR)"), h$1("p", { className: "dfy-card-desc" }, "支持 MiMo 与 MiniMax 多音色语音合成，并可自动识别好友发来的 QQ 语音消息")), h$1("span", { className: data.credentials[activeProvider] ? "dfy-badge dfy-badge-ok" : "dfy-badge dfy-badge-warn" }, data.credentials[activeProvider] ? `${activeProvider} 密钥已配` : `${activeProvider} 未配密钥`)), h$1(SwitchControl, {
					title: "允许发 QQ 语音消息",
					description: "对话时调用 voice_speak 自动按默认声线发送语音（无需手动填复杂参数）",
					checked: data.settings.speech.enabled,
					onChange: (checked) => void patchSettings({ speech: { enabled: checked } })
				}), h$1(SwitchControl, {
					title: "自动转写好友发来的语音消息",
					description: "优先读取 QQ 内置语音转文字，缺失时下载音频通过 MiMo ASR 转写",
					checked: data.settings.speech.asrEnabled,
					onChange: (checked) => void patchSettings({ speech: { asrEnabled: checked } })
				}), h$1("div", { className: "dfy-grid-2" }, h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "当前语音服务商"), h$1("select", {
					className: "dfy-select",
					value: activeProvider,
					onChange: (e) => void patchSettings({ speech: { provider: e.target.value } })
				}, h$1("option", { value: "mimo" }, `MiMo TTS (${data.credentials.mimo ? "已配置密钥" : "未配密钥"})`), h$1("option", { value: "minimax" }, `MiniMax TTS (${data.credentials.minimax ? "已配置密钥" : "未配密钥"})`))), h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, `设置 ${activeProvider} API Key`), h$1("div", { className: "dfy-row" }, h$1("input", {
					type: "password",
					className: "dfy-input",
					style: { flex: 1 },
					placeholder: `输入新的 ${activeProvider} API Key`,
					value: activeProvider === "mimo" ? apiKeys.mimo : apiKeys.minimax,
					onChange: (e) => setApiKeys({
						...apiKeys,
						[activeProvider]: e.target.value
					})
				}), h$1("button", {
					type: "button",
					className: "dfy-btn dfy-btn-primary",
					onClick: () => void saveCredential(activeProvider, activeProvider === "mimo" ? apiKeys.mimo : apiKeys.minimax)
				}, "保存密钥"))), h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, `预设音色（${providerVoices.length} 种官方音色）`), h$1("select", {
					className: "dfy-select",
					value: isKnownPresetVoice ? activeCfg.voice : "__custom__",
					onChange: (e) => {
						if (e.target.value !== "__custom__") updateSpeechCfg({ voice: e.target.value });
					}
				}, !isKnownPresetVoice ? h$1("option", { value: "__custom__" }, `自定义音色 (${activeCfg.voice})`) : null, [...voiceGroups.entries()].map(([grpName, items]) => h$1("optgroup", {
					key: grpName,
					label: grpName
				}, items.map((v) => h$1("option", {
					key: v.id,
					value: v.id
				}, `${v.name} (${v.id})`)))))), h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "当前音色 ID（支持填写自定义 / 复刻音色）"), h$1("input", {
					type: "text",
					className: "dfy-input",
					placeholder: activeProvider === "minimax" ? "例如 female-shaonv" : "例如 冰糖 / mimo_default",
					value: activeCfg.voice,
					onChange: (e) => updateSpeechCfg({ voice: e.target.value })
				})), h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "语音合成模型"), h$1("select", {
					className: "dfy-select",
					value: activeCfg.model,
					onChange: (e) => updateSpeechCfg({ model: e.target.value })
				}, !ttsModelOptions.includes(activeCfg.model) ? h$1("option", { value: activeCfg.model }, activeCfg.model) : null, ttsModelOptions.map((m) => h$1("option", {
					key: m,
					value: m
				}, m)))), h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "默认语速"), h$1("select", {
					className: "dfy-select",
					value: String(activeCfg.speed),
					onChange: (e) => updateSpeechCfg({ speed: Number(e.target.value) })
				}, !SPEECH_SPEED_OPTIONS.includes(activeCfg.speed) ? h$1("option", { value: String(activeCfg.speed) }, `${activeCfg.speed}x`) : null, SPEECH_SPEED_OPTIONS.map((sp) => h$1("option", {
					key: String(sp),
					value: String(sp)
				}, `${sp}x`))))), h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "默认语气 / 风格提示（可选）"), h$1("input", {
					type: "text",
					className: "dfy-input",
					placeholder: activeProvider === "minimax" ? "MiniMax 情绪关键词（如 happy / gentle）或留空" : "如：开心、温柔、俏皮、悄悄话（留空按自然语气）",
					value: activeCfg.emotion ?? "",
					onChange: (e) => updateSpeechCfg({ emotion: e.target.value })
				})), h$1("div", { className: "dfy-row" }, h$1("button", {
					type: "button",
					className: "dfy-btn dfy-btn-primary",
					disabled: busy,
					onClick: () => void patchSettings({ speech: { [activeProvider]: {
						model: activeCfg.model,
						voice: activeCfg.voice.trim() || (activeProvider === "minimax" ? "female-shaonv" : "mimo_default"),
						speed: activeCfg.speed,
						...activeCfg.emotion?.trim() ? { emotion: activeCfg.emotion.trim() } : { emotion: "" }
					} } }, "语音音色与参数已保存")
				}, "保存语音配置")), h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "试听文本（使用上方当前选定音色与语速试听）"), h$1("div", { className: "dfy-row" }, h$1("input", {
					type: "text",
					className: "dfy-input",
					style: { flex: 1 },
					value: ttsPreviewText,
					onChange: (e) => setTtsPreviewText(e.target.value)
				}), h$1("button", {
					type: "button",
					className: "dfy-btn dfy-btn-secondary",
					onClick: async () => {
						try {
							const res = await apiJson("speech/preview", {
								method: "POST",
								body: {
									text: ttsPreviewText,
									provider: activeProvider,
									model: activeCfg.model,
									voice: activeCfg.voice,
									speed: activeCfg.speed,
									emotion: activeCfg.emotion
								}
							});
							setTtsAudioUrl(res.audioDataUrl);
							flash("试听音频已生成");
						} catch (e) {
							setError(e instanceof Error ? e.message : "生成试听失败");
						}
					}
				}, "生成试听"))), ttsAudioUrl ? h$1("audio", {
					controls: true,
					src: ttsAudioUrl,
					style: { width: "100%" }
				}) : null);
			};
			const renderCreativeTab = () => {
				const imgCfg = data.settings.images;
				const updateImg = (partial) => setData({
					...data,
					settings: {
						...data.settings,
						images: {
							...imgCfg,
							...partial
						}
					}
				});
				const imgSpec = resolveImageModelSpec(imgCfg.model);
				const isKnownModel = IMAGE_MODEL_SPECS.some((s) => s.id === imgCfg.model || s.aliases?.includes(imgCfg.model));
				const modelGroups = [...new Set(IMAGE_MODEL_SPECS.map((s) => s.group))];
				const sizeInList = imgSpec.sizes.includes(imgCfg.size);
				const effectiveFormat = imgSpec.supportsOutputFormat ? imgCfg.outputFormat : "png";
				const isGif = imgSpec.supportsOutputFormat && effectiveFormat === "gif";
				const isSvg = imgSpec.supportsOutputFormat && effectiveFormat === "svg";
				return h$1("div", { style: {
					display: "flex",
					flexDirection: "column",
					gap: "14px"
				} }, h$1("div", { className: "dfy-card" }, h$1("div", { className: "dfy-card-head" }, h$1("div", null, h$1("h3", { className: "dfy-card-title" }, "ApiMart 创意生图与自拍"), h$1("p", { className: "dfy-card-desc" }, "支持 Nano Banana 2.1 / Flash 3.1 / Lite 与 GPT-Image 2.6 全系列模型，按所选模型自动切换专属参数")), h$1("span", { className: data.credentials.apimart ? "dfy-badge dfy-badge-ok" : "dfy-badge dfy-badge-warn" }, data.credentials.apimart ? `密钥已配置 · ${imgCfg.model}` : "未配置密钥")), h$1(SwitchControl, {
					title: "启用创意生图与自拍能力",
					description: "开启后对话及自主生活可调用 image_generate 生成图片或参考人设形象自拍",
					checked: imgCfg.enabled,
					onChange: (checked) => void patchSettings({ images: { enabled: checked } })
				}), h$1("div", { className: "dfy-row" }, h$1("input", {
					type: "password",
					className: "dfy-input",
					style: { flex: 1 },
					placeholder: "输入 ApiMart API Key",
					value: apiKeys.apimart,
					onChange: (e) => setApiKeys({
						...apiKeys,
						apimart: e.target.value
					})
				}), h$1("button", {
					type: "button",
					className: "dfy-btn dfy-btn-primary",
					onClick: () => void saveCredential("apimart", apiKeys.apimart)
				}, "保存密钥")), h$1("div", { className: "dfy-grid-2" }, h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "生图模型"), h$1("select", {
					className: "dfy-select",
					value: isKnownModel ? imgSpec.id : "__custom__",
					onChange: (e) => {
						const val = e.target.value;
						if (val === "__custom__") {
							updateImg({ model: isKnownModel ? "" : imgCfg.model });
							return;
						}
						const nextSpec = resolveImageModelSpec(val);
						const nextRes = nextSpec.resolutions.includes(imgCfg.resolution) ? imgCfg.resolution : nextSpec.resolutions.includes("1K") ? "1K" : nextSpec.resolutions[0];
						const nextN = Math.min(nextSpec.maxN, Math.max(1, imgCfg.n || 1));
						const nextSize = nextSpec.sizes.includes(imgCfg.size) ? imgCfg.size : "auto";
						const nextFmt = nextSpec.supportsOutputFormat ? imgCfg.outputFormat : "png";
						updateImg({
							model: val,
							resolution: nextRes,
							n: nextN,
							size: nextSize,
							outputFormat: nextFmt
						});
					}
				}, modelGroups.map((grp) => h$1("optgroup", {
					key: grp,
					label: grp
				}, IMAGE_MODEL_SPECS.filter((s) => s.group === grp).map((s) => h$1("option", {
					key: s.id,
					value: s.id
				}, `${s.label} (${s.id})`)))), h$1("option", { value: "__custom__" }, "自定义模型 ID...")), h$1("span", { className: "dfy-hint" }, imgSpec.description)), !isKnownModel ? h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "自定义模型 ID"), h$1("input", {
					type: "text",
					className: "dfy-input",
					placeholder: "例如 gemini-3.1-flash-image-preview",
					value: imgCfg.model,
					onChange: (e) => updateImg({ model: e.target.value })
				})) : h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "ApiMart 接口地址"), h$1("input", {
					type: "text",
					className: "dfy-input",
					placeholder: "https://api.apimart.ai",
					value: imgCfg.baseUrl,
					onChange: (e) => updateImg({ baseUrl: e.target.value })
				})), !isKnownModel ? h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "ApiMart 接口地址"), h$1("input", {
					type: "text",
					className: "dfy-input",
					placeholder: "https://api.apimart.ai",
					value: imgCfg.baseUrl,
					onChange: (e) => updateImg({ baseUrl: e.target.value })
				})) : null, imgSpec.supportsVersion ? h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "GPT-Image 版本 (version)"), h$1("select", {
					className: "dfy-select",
					value: imgCfg.version,
					onChange: (e) => updateImg({ version: e.target.value })
				}, h$1("option", { value: "flare" }, "Flare（默认 · 速度优先）"), h$1("option", { value: "sunburst" }, "Sunburst（精细构图与编辑）"))) : null, imgSpec.supportsOutputFormat ? h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "输出格式 (output_format)"), h$1("select", {
					className: "dfy-select",
					value: imgCfg.outputFormat,
					onChange: (e) => updateImg({ outputFormat: e.target.value })
				}, h$1("option", { value: "png" }, "PNG（默认无损，支持透明背景）"), h$1("option", { value: "jpeg" }, "JPEG（体积更小，可设压缩质量）"), h$1("option", { value: "webp" }, "WebP（支持透明与压缩）"), h$1("option", { value: "gif" }, "GIF 动图"), h$1("option", { value: "svg" }, "SVG 矢量图（2.6 支持）"))) : null, !isGif ? h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "画面比例 / 尺寸 (size)"), h$1("select", {
					className: "dfy-select",
					value: sizeInList ? imgCfg.size : "__pixel__",
					onChange: (e) => {
						const val = e.target.value;
						if (val === "__pixel__") updateImg({ size: sizeInList ? "1024x1024" : imgCfg.size });
						else updateImg({ size: val });
					}
				}, imgSpec.sizes.map((s) => h$1("option", {
					key: s,
					value: s
				}, s === "auto" ? "auto（自动比例）" : s)), imgSpec.allowExactPixelSize ? h$1("option", { value: "__pixel__" }, "精确像素（如 1600x1200）") : null), imgSpec.allowExactPixelSize && !sizeInList ? h$1("input", {
					type: "text",
					className: "dfy-input",
					placeholder: "宽x高（需为16倍数，如 1600x1200）",
					value: imgCfg.size,
					onChange: (e) => updateImg({ size: e.target.value })
				}) : null) : imgSpec.family === "gpt-image-2.6" ? h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "GIF 单帧像素尺寸 (size，auto=512x512)"), h$1("input", {
					type: "text",
					className: "dfy-input",
					placeholder: "auto 或 512x512 / 768x768",
					value: imgCfg.size === "auto" || /^\d+x\d+$/i.test(imgCfg.size) ? imgCfg.size : "auto",
					onChange: (e) => updateImg({ size: e.target.value })
				})) : null, !isGif ? h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "分辨率档位 (resolution)"), h$1("select", {
					className: "dfy-select",
					disabled: imgSpec.resolutions.length <= 1,
					value: imgSpec.resolutions.includes(imgCfg.resolution) ? imgCfg.resolution : imgSpec.resolutions[0],
					onChange: (e) => updateImg({ resolution: e.target.value })
				}, imgSpec.resolutions.map((r) => h$1("option", {
					key: r,
					value: r
				}, r))), imgSpec.family === "gemini-flash-lite" ? h$1("span", { className: "dfy-hint" }, "Lite 模型仅支持 1K 分辨率") : null) : null, h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, `单次生成张数 (n，上限 ${isSvg ? 1 : imgSpec.maxN})`), h$1("input", {
					type: "number",
					min: 1,
					max: isSvg ? 1 : imgSpec.maxN,
					disabled: imgSpec.maxN <= 1 || isSvg,
					className: "dfy-input",
					value: Math.min(isSvg ? 1 : imgSpec.maxN, Math.max(1, imgCfg.n || 1)),
					onChange: (e) => updateImg({ n: Math.max(1, Math.min(imgSpec.maxN, Number(e.target.value) || 1)) })
				})), imgSpec.supportsQuality ? h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "渲染质量 (quality)"), h$1("select", {
					className: "dfy-select",
					value: imgCfg.quality,
					onChange: (e) => updateImg({ quality: e.target.value })
				}, h$1("option", { value: "auto" }, "auto（自动）"), h$1("option", { value: "low" }, "low（快速）"), h$1("option", { value: "medium" }, "medium（均衡）"), h$1("option", { value: "high" }, "high（高精细）"), h$1("option", { value: "xhigh" }, "xhigh（极高）"), h$1("option", { value: "max" }, "max（最高）"))) : null, imgSpec.supportsComplexity ? h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "规划复杂度 (complexity)"), h$1("select", {
					className: "dfy-select",
					value: imgCfg.complexity,
					onChange: (e) => updateImg({ complexity: e.target.value })
				}, h$1("option", { value: "" }, "默认（不下发）"), h$1("option", { value: "low" }, "low（简洁/微调）"), h$1("option", { value: "medium" }, "medium（适中）"), h$1("option", { value: "high" }, "high（复杂文字/构图）"))) : null, imgSpec.supportsBackground ? h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "背景模式 (background)"), h$1("select", {
					className: "dfy-select",
					value: imgCfg.background,
					onChange: (e) => updateImg({ background: e.target.value })
				}, h$1("option", { value: "auto" }, "auto（自动）"), h$1("option", { value: "opaque" }, "opaque（不透明）"), h$1("option", { value: "transparent" }, "transparent（透明，PNG/WebP/SVG适用）"))) : null, imgSpec.supportsOutputCompression && (effectiveFormat === "jpeg" || effectiveFormat === "webp") ? h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "压缩质量 (output_compression，0-100)"), h$1("input", {
					type: "number",
					min: 0,
					max: 100,
					className: "dfy-input",
					value: imgCfg.outputCompression,
					onChange: (e) => updateImg({ outputCompression: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })
				})) : null, imgSpec.supportsModeration ? h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "审核强度 (moderation)"), h$1("select", {
					className: "dfy-select",
					value: imgCfg.moderation,
					onChange: (e) => updateImg({ moderation: e.target.value })
				}, h$1("option", { value: "low" }, "low（宽松，默认）"), h$1("option", { value: "auto" }, "auto（标准）"))) : null, imgSpec.supportsGifParams && isGif ? h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "GIF 帧数 (frame_count，2-16)"), h$1("input", {
					type: "number",
					min: 2,
					max: 16,
					className: "dfy-input",
					value: imgCfg.frameCount,
					onChange: (e) => updateImg({ frameCount: Math.max(2, Math.min(16, Number(e.target.value) || 9)) })
				})) : null, imgSpec.supportsGifParams && isGif ? h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "GIF 每帧时长 (frame_duration_ms)"), h$1("input", {
					type: "number",
					min: 20,
					max: 5e3,
					step: 10,
					className: "dfy-input",
					value: imgCfg.frameDurationMs,
					onChange: (e) => updateImg({ frameDurationMs: Math.max(20, Math.min(5e3, Number(e.target.value) || 200)) })
				})) : null, imgSpec.supportsSvgParams && isSvg ? h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "SVG 编写文本模型 (svg.model)"), h$1("input", {
					type: "text",
					className: "dfy-input",
					placeholder: "如 gpt-5.4-mini / gpt-5.6-sol / gpt-4.1-mini",
					value: imgCfg.svgModel,
					onChange: (e) => updateImg({ svgModel: e.target.value })
				})) : null, imgSpec.supportsSvgParams && isSvg ? h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "SVG 编写思考深度 (svg.reasoning.effort)"), h$1("select", {
					className: "dfy-select",
					value: imgCfg.svgReasoningEffort,
					onChange: (e) => updateImg({ svgReasoningEffort: e.target.value })
				}, h$1("option", { value: "" }, "省略（模型默认）"), h$1("option", { value: "none" }, "none"), h$1("option", { value: "minimal" }, "minimal"), h$1("option", { value: "low" }, "low"), h$1("option", { value: "medium" }, "medium"), h$1("option", { value: "high" }, "high"), h$1("option", { value: "xhigh" }, "xhigh"), h$1("option", { value: "max" }, "max"))) : null, h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "异步轮询间隔 (ms，3000-30000)"), h$1("input", {
					type: "number",
					min: 3e3,
					max: 3e4,
					step: 500,
					className: "dfy-input",
					value: imgCfg.pollIntervalMs,
					onChange: (e) => updateImg({ pollIntervalMs: Math.max(3e3, Math.min(3e4, Number(e.target.value) || 4e3)) })
				})), h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "最长任务等待 (ms，180000-600000)"), h$1("input", {
					type: "number",
					min: 18e4,
					max: 6e5,
					step: 1e4,
					className: "dfy-input",
					value: imgCfg.maxWaitMs,
					onChange: (e) => updateImg({ maxWaitMs: Math.max(18e4, Math.min(6e5, Number(e.target.value) || 3e5)) })
				})), h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "每日生图上限 (张)"), h$1("input", {
					type: "number",
					min: 1,
					max: 1e3,
					className: "dfy-input",
					value: imgCfg.dailyLimit,
					onChange: (e) => updateImg({ dailyLimit: Math.max(1, Math.min(1e3, Number(e.target.value) || 10)) })
				}))), h$1(SwitchControl, {
					title: "提交前执行 NSFW 内容审核 (nsfw_check)",
					description: "关闭可减少额外审核耗时与费用；按需开启",
					checked: imgCfg.nsfwCheck,
					onChange: (checked) => updateImg({ nsfwCheck: checked })
				}), imgSpec.supportsOfficialFallback ? h$1(SwitchControl, {
					title: "失败时回退官方渠道完成 (official_fallback)",
					description: "仅 Ext 版模型可用：Ext 任务失败时自动切官方通道重试并按 token 计费",
					checked: imgCfg.officialFallback,
					onChange: (checked) => updateImg({ officialFallback: checked })
				}) : null, imgSpec.supportsGoogleSearch ? h$1(SwitchControl, {
					title: "启用 Google 搜索增强 (google_search)",
					description: "生成涉及真实世界人物、地标或时事图时可先联网检索资料",
					checked: imgCfg.googleSearch,
					onChange: (checked) => updateImg({
						googleSearch: checked,
						...!checked ? { googleImageSearch: false } : {}
					})
				}) : null, imgSpec.supportsGoogleSearch && imgCfg.googleSearch ? h$1(SwitchControl, {
					title: "启用 Google 图片检索参考 (google_image_search)",
					description: "与文字搜索增强配合使用，抓取网络视觉参考辅助生图",
					checked: imgCfg.googleImageSearch,
					onChange: (checked) => updateImg({ googleImageSearch: checked })
				}) : null, h$1("div", { className: "dfy-row" }, h$1("button", {
					type: "button",
					className: "dfy-btn dfy-btn-primary",
					disabled: busy,
					onClick: () => void patchSettings({ images: {
						baseUrl: imgCfg.baseUrl,
						model: imgCfg.model.trim() || "gemini-3.1-flash-image-preview",
						size: imgCfg.size,
						resolution: imgCfg.resolution,
						n: imgCfg.n,
						nsfwCheck: imgCfg.nsfwCheck,
						officialFallback: imgCfg.officialFallback,
						googleSearch: imgCfg.googleSearch,
						googleImageSearch: imgCfg.googleImageSearch,
						version: imgCfg.version,
						quality: imgCfg.quality,
						outputFormat: imgCfg.outputFormat,
						outputCompression: imgCfg.outputCompression,
						background: imgCfg.background,
						moderation: imgCfg.moderation,
						complexity: imgCfg.complexity,
						frameCount: imgCfg.frameCount,
						frameDurationMs: imgCfg.frameDurationMs,
						svgModel: imgCfg.svgModel,
						svgReasoningEffort: imgCfg.svgReasoningEffort,
						pollIntervalMs: imgCfg.pollIntervalMs,
						maxWaitMs: imgCfg.maxWaitMs,
						dailyLimit: imgCfg.dailyLimit
					} }, "生图模型与参数已保存")
				}, "保存生图配置")), h$1("div", {
					className: "dfy-field",
					style: {
						borderTop: "1px solid var(--dfy-border, #e5e7eb)",
						paddingTop: "12px"
					}
				}, h$1("label", { className: "dfy-label" }, "快速测试当前模型与参数"), h$1("div", { className: "dfy-row" }, h$1("input", {
					type: "text",
					className: "dfy-input",
					style: { flex: 1 },
					placeholder: "输入测试生图提示词...",
					value: imgTestPrompt,
					onChange: (e) => setImgTestPrompt(e.target.value)
				}), h$1("label", {
					className: "dfy-row",
					style: {
						fontSize: "12px",
						cursor: "pointer",
						gap: "4px"
					}
				}, h$1("input", {
					type: "checkbox",
					checked: imgTestSelfPortrait,
					onChange: (e) => setImgTestSelfPortrait(e.target.checked)
				}), "参考人设自拍"), h$1("button", {
					type: "button",
					className: "dfy-btn dfy-btn-secondary",
					disabled: busy || !data.credentials.apimart,
					onClick: async () => {
						setBusy(true);
						setError("");
						try {
							const res = await apiJson("images/generate", {
								method: "POST",
								body: {
									prompt: imgTestPrompt,
									selfPortrait: imgTestSelfPortrait,
									baseUrl: imgCfg.baseUrl,
									model: imgCfg.model.trim() || "gemini-3.1-flash-image-preview",
									size: imgCfg.size,
									resolution: imgCfg.resolution,
									n: imgCfg.n,
									nsfwCheck: imgCfg.nsfwCheck,
									officialFallback: imgCfg.officialFallback,
									googleSearch: imgCfg.googleSearch,
									googleImageSearch: imgCfg.googleImageSearch,
									version: imgCfg.version,
									quality: imgCfg.quality,
									outputFormat: imgCfg.outputFormat,
									outputCompression: imgCfg.outputCompression,
									background: imgCfg.background,
									moderation: imgCfg.moderation,
									complexity: imgCfg.complexity,
									frameCount: imgCfg.frameCount,
									frameDurationMs: imgCfg.frameDurationMs,
									svgModel: imgCfg.svgModel,
									svgReasoningEffort: imgCfg.svgReasoningEffort
								}
							});
							await refreshCreative();
							flash(`测试生图成功（共 ${res.items?.length ?? 1} 张）`);
						} catch (e) {
							setError(e instanceof Error ? e.message : "测试生图失败");
						} finally {
							setBusy(false);
						}
					}
				}, busy ? "生成中..." : "测试生图"))), images.length > 0 ? h$1("div", { className: "dfy-meme-grid" }, images.slice(0, 8).map((img) => h$1("div", {
					key: img.fileName,
					className: "dfy-meme-card"
				}, h$1("img", {
					className: "dfy-meme-thumb",
					src: `${COMPANION_API_PATH}/media?path=${encodeURIComponent(img.filePath)}`,
					alt: img.prompt || img.fileName
				}), h$1("div", {
					className: "dfy-hint",
					style: {
						overflow: "hidden",
						textOverflow: "ellipsis",
						whiteSpace: "nowrap"
					}
				}, img.prompt || img.fileName)))) : h$1("div", { className: "dfy-hint" }, "暂无生成图片记录")), h$1("div", { className: "dfy-card" }, h$1("div", { className: "dfy-card-head" }, h$1("div", null, h$1("h3", { className: "dfy-card-title" }, "Cloudflare 云端浏览与临时网页部署"), h$1("p", { className: "dfy-card-desc" }, "配置 Account ID 与 Workers 子域名即可渲染动态网页并发布短链预览页")), h$1("span", { className: data.credentials.cloudflare && data.settings.browser.accountId.trim() ? "dfy-badge dfy-badge-ok" : "dfy-badge dfy-badge-warn" }, data.credentials.cloudflare && data.settings.browser.accountId.trim() ? "Cloudflare 已就绪" : "未配置 Cloudflare（网页读取自动降级本地抓取）")), h$1("div", { className: "dfy-grid-2" }, h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "Cloudflare Account ID"), h$1("input", {
					type: "text",
					className: "dfy-input",
					placeholder: "例如 32 位账户 ID",
					value: data.settings.browser.accountId,
					onChange: (e) => setData({
						...data,
						settings: {
							...data.settings,
							browser: {
								...data.settings.browser,
								accountId: e.target.value
							}
						}
					})
				})), h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "Workers 子域名称"), h$1("input", {
					type: "text",
					className: "dfy-input",
					placeholder: "例如 my-subdomain（不含 .workers.dev）",
					value: data.settings.deployments.workersSubdomain,
					onChange: (e) => setData({
						...data,
						settings: {
							...data.settings,
							deployments: {
								...data.settings.deployments,
								workersSubdomain: e.target.value
							}
						}
					})
				}))), h$1("div", { className: "dfy-row" }, h$1("input", {
					type: "password",
					className: "dfy-input",
					style: { flex: 1 },
					placeholder: "输入 Cloudflare API Token",
					value: apiKeys.cloudflare,
					onChange: (e) => setApiKeys({
						...apiKeys,
						cloudflare: e.target.value
					})
				}), h$1("button", {
					type: "button",
					className: "dfy-btn dfy-btn-secondary",
					disabled: busy,
					onClick: async () => {
						setBusy(true);
						setError("");
						try {
							if (apiKeys.cloudflare.trim()) {
								await apiJson("credential", {
									method: "POST",
									body: {
										provider: "cloudflare",
										value: apiKeys.cloudflare.trim()
									}
								});
								setApiKeys({
									...apiKeys,
									cloudflare: ""
								});
							}
							const accountId = data.settings.browser.accountId.trim();
							const workersSubdomain = data.settings.deployments.workersSubdomain.trim();
							await apiJson("settings", {
								method: "PATCH",
								body: { patch: {
									browser: {
										enabled: true,
										accountId
									},
									deployments: {
										enabled: Boolean(accountId && workersSubdomain),
										workersSubdomain
									}
								} }
							});
							await refreshState();
							flash("Cloudflare Token 与参数已保存");
						} catch (e) {
							setError(e instanceof Error ? e.message : "保存 Cloudflare 配置失败");
						} finally {
							setBusy(false);
						}
					}
				}, "保存 Token"), h$1("button", {
					type: "button",
					className: "dfy-btn dfy-btn-primary",
					disabled: busy,
					onClick: async () => {
						setBusy(true);
						setError("");
						try {
							if (apiKeys.cloudflare.trim()) {
								await apiJson("credential", {
									method: "POST",
									body: {
										provider: "cloudflare",
										value: apiKeys.cloudflare.trim()
									}
								});
								setApiKeys({
									...apiKeys,
									cloudflare: ""
								});
							}
							await apiJson("settings", {
								method: "PATCH",
								body: { patch: {
									browser: {
										enabled: true,
										accountId: data.settings.browser.accountId.trim()
									},
									deployments: {
										enabled: true,
										workersSubdomain: data.settings.deployments.workersSubdomain.trim()
									}
								} }
							});
							await refreshState();
							flash("Cloudflare 配置已保存并启用");
						} catch (e) {
							setError(e instanceof Error ? e.message : "保存 Cloudflare 配置失败");
						} finally {
							setBusy(false);
						}
					}
				}, "保存配置并启用")), deployments.length > 0 ? h$1("div", { className: "dfy-list" }, deployments.map((d) => h$1("div", {
					key: d.id,
					className: "dfy-list-item"
				}, h$1("a", {
					href: d.url,
					target: "_blank",
					rel: "noreferrer",
					style: { color: "var(--dfy-accent, #2563eb)" }
				}, `${d.title} (${d.url})`), h$1("button", {
					type: "button",
					className: "dfy-btn dfy-btn-danger dfy-btn-sm",
					onClick: async () => {
						await apiJson(`deployments/${encodeURIComponent(d.id)}`, { method: "DELETE" });
						await refreshCreative();
					}
				}, "下线")))) : null));
			};
			const renderQqTab = () => {
				const chatCfg = data.settings.chat ?? {
					c2cWaitMs: 1500,
					c2cMaxWaitMs: 5e3,
					groupWaitMs: 2500,
					groupMentionWaitMs: 1500,
					groupMaxWaitMs: 8e3,
					mergeMixedGroupAdmin: true,
					multiBubble: true,
					groupReplyMode: "mention_or_name",
					groupMultiBubble: false,
					groupTriggerAliases: []
				};
				const updateChat = (partial) => setData({
					...data,
					settings: {
						...data.settings,
						chat: {
							...chatCfg,
							...partial
						}
					}
				});
				const rot = data.settings.rotation;
				const updateRot = (partial) => setData({
					...data,
					settings: {
						...data.settings,
						rotation: {
							...rot,
							...partial
						}
					}
				});
				const rotStatusBadge = !rot.enabled ? "已关闭" : rot.mode === "daily" ? `已开启 · 每日 ${String(rot.dailyHour).padStart(2, "0")}:00` : `已开启 · 群聊每 ${rot.groupIntervalHours} 小时`;
				return h$1("div", { style: {
					display: "flex",
					flexDirection: "column",
					gap: "14px"
				} }, h$1(BindPage, { onBound: () => void refreshState() }), h$1(ConfigPanel, {
					models: data.models,
					defaultModel: data.defaultModel,
					presets: data.presets
				}), h$1("div", { className: "dfy-card" }, h$1("div", { className: "dfy-card-head" }, h$1("div", null, h$1("h3", { className: "dfy-card-title" }, "消息聚合防连发（防逐条回复）"), h$1("p", { className: "dfy-card-desc" }, "群友或好友连续快速发送多条消息时，自动等待话音落下后合并成一轮再回复")), h$1("span", { className: "dfy-badge dfy-badge-brand" }, `群聊 ${(chatCfg.groupWaitMs / 1e3).toFixed(1)}s · @ ${(chatCfg.groupMentionWaitMs / 1e3).toFixed(1)}s`)), h$1("div", { className: "dfy-grid-2" }, h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "群聊普通消息等待 (ms，0-15000)"), h$1("input", {
					type: "number",
					min: 0,
					max: 15e3,
					step: 100,
					className: "dfy-input",
					value: chatCfg.groupWaitMs,
					onChange: (e) => updateChat({ groupWaitMs: Math.max(0, Math.min(15e3, Number(e.target.value) || 0)) })
				})), h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "群聊 @机器人 等待 (ms，0-15000)"), h$1("input", {
					type: "number",
					min: 0,
					max: 15e3,
					step: 100,
					className: "dfy-input",
					value: chatCfg.groupMentionWaitMs,
					onChange: (e) => updateChat({ groupMentionWaitMs: Math.max(0, Math.min(15e3, Number(e.target.value) || 0)) })
				})), h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "群聊最长等待上限 (ms，500-30000)"), h$1("input", {
					type: "number",
					min: 500,
					max: 3e4,
					step: 500,
					className: "dfy-input",
					value: chatCfg.groupMaxWaitMs,
					onChange: (e) => updateChat({ groupMaxWaitMs: Math.max(500, Math.min(3e4, Number(e.target.value) || 500)) })
				})), h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "私聊连发等待 (ms，0-15000)"), h$1("input", {
					type: "number",
					min: 0,
					max: 15e3,
					step: 100,
					className: "dfy-input",
					value: chatCfg.c2cWaitMs,
					onChange: (e) => updateChat({ c2cWaitMs: Math.max(0, Math.min(15e3, Number(e.target.value) || 0)) })
				})), h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "私聊最长等待上限 (ms，500-30000)"), h$1("input", {
					type: "number",
					min: 500,
					max: 3e4,
					step: 500,
					className: "dfy-input",
					value: chatCfg.c2cMaxWaitMs,
					onChange: (e) => updateChat({ c2cMaxWaitMs: Math.max(500, Math.min(3e4, Number(e.target.value) || 500)) })
				}))), h$1(SwitchControl, {
					title: "群聊管理员与普通群友混发时合并为一轮回复",
					description: "开启后在同一等待窗口内混发的消息会按普通权限合并处理（避免反复拆轮回复）；管理员单独发言仍保留完整权限",
					checked: chatCfg.mergeMixedGroupAdmin,
					onChange: (checked) => void patchSettings({ chat: { mergeMixedGroupAdmin: checked } })
				}), h$1("div", {
					className: "dfy-grid-2",
					style: { marginTop: "8px" }
				}, h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "群聊触发策略（静默旁听上下文，不乱接话）"), h$1("select", {
					className: "dfy-select",
					value: chatCfg.groupReplyMode ?? "mention_or_name",
					onChange: (e) => {
						const mode = e.target.value;
						updateChat({ groupReplyMode: mode });
						patchSettings({ chat: { groupReplyMode: mode } }, "群聊触发策略已更新");
					}
				}, h$1("option", { value: "mention_or_name" }, "@我 / 回复我 / 明确叫名字时响应（推荐）"), h$1("option", { value: "mention_only" }, "仅 @我 时才触发回复（最安静）"), h$1("option", { value: "smart_all" }, "旁听全部群消息并由模型自判 chat_skip"))), h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "额外触发昵称/别名（空格或逗号分隔，当前昵称默认有效）"), h$1("input", {
					type: "text",
					className: "dfy-input",
					placeholder: "例如：小鲸鱼 肥鱼",
					value: (chatCfg.groupTriggerAliases ?? []).join(" "),
					onChange: (e) => {
						const aliases = e.target.value.split(/[\s,，]+/u).map((s) => s.trim()).filter(Boolean).slice(0, 20);
						updateChat({ groupTriggerAliases: aliases });
					}
				}))), h$1(SwitchControl, {
					title: "群聊允许 ||| 多气泡连发",
					description: "默认关闭，群聊仅发一条完整回复；开启后最多拆为 2 条短气泡",
					checked: Boolean(chatCfg.groupMultiBubble),
					onChange: (checked) => {
						updateChat({ groupMultiBubble: checked });
						patchSettings({ chat: { groupMultiBubble: checked } }, "群聊多气泡设置已更新");
					}
				}), h$1("div", { className: "dfy-row" }, h$1("button", {
					type: "button",
					className: "dfy-btn dfy-btn-primary",
					disabled: busy,
					onClick: () => void patchSettings({ chat: {
						c2cWaitMs: chatCfg.c2cWaitMs,
						c2cMaxWaitMs: chatCfg.c2cMaxWaitMs,
						groupWaitMs: chatCfg.groupWaitMs,
						groupMentionWaitMs: chatCfg.groupMentionWaitMs,
						groupMaxWaitMs: chatCfg.groupMaxWaitMs,
						groupTriggerAliases: chatCfg.groupTriggerAliases ?? []
					} }, "消息聚合节奏与群聊触发词已保存")
				}, "保存聚合节奏"))), h$1("div", { className: "dfy-card" }, h$1("div", { className: "dfy-card-head" }, h$1("div", null, h$1("h3", { className: "dfy-card-title" }, "定时新开对话与上下文交接"), h$1("p", { className: "dfy-card-desc" }, "自动定期新开轻量对话防止群聊上下文爆炸；新开前先蒸馏知识库并生成交接重点，聊天不失忆")), h$1("span", { className: rot.enabled ? "dfy-badge dfy-badge-ok" : "dfy-badge" }, rotStatusBadge)), h$1(SwitchControl, {
					title: "启用自动定时新开对话",
					description: "在空闲间隙或新消息到来前自动翻篇；正在回复时不会强行打断",
					checked: rot.enabled,
					onChange: (checked) => void patchSettings({ rotation: { enabled: checked } })
				}), h$1(SwitchControl, {
					title: "群聊自动新开对话（推荐开启）",
					description: "群消息多、最容易上下文膨胀，按周期自动归档并开新会话",
					checked: rot.groupEnabled,
					onChange: (checked) => void patchSettings({ rotation: { groupEnabled: checked } })
				}), h$1(SwitchControl, {
					title: "私聊自动新开对话",
					description: "私聊一般话题延续性强，可按需开启更长周期轮转",
					checked: rot.c2cEnabled,
					onChange: (checked) => void patchSettings({ rotation: { c2cEnabled: checked } })
				}), h$1("div", { className: "dfy-grid-2" }, h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "定时模式"), h$1("select", {
					className: "dfy-select",
					value: rot.mode,
					onChange: (e) => updateRot({ mode: e.target.value })
				}, h$1("option", { value: "interval" }, "按间隔小时自动翻篇（推荐）"), h$1("option", { value: "daily" }, "每日固定整点自动翻篇"))), rot.mode === "daily" ? h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "每日翻篇时间（整点）"), h$1("select", {
					className: "dfy-select",
					value: String(rot.dailyHour),
					onChange: (e) => updateRot({ dailyHour: Number(e.target.value) })
				}, Array.from({ length: 24 }, (_, hr) => h$1("option", {
					key: hr,
					value: String(hr)
				}, `${String(hr).padStart(2, "0")}:00`)))) : h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "群聊轮转间隔（小时，1-168）"), h$1("input", {
					type: "number",
					min: 1,
					max: 168,
					className: "dfy-input",
					value: rot.groupIntervalHours,
					onChange: (e) => updateRot({ groupIntervalHours: Math.max(1, Math.min(168, Number(e.target.value) || 6)) })
				})), rot.mode === "interval" ? h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "私聊轮转间隔（小时，1-336）"), h$1("input", {
					type: "number",
					min: 1,
					max: 336,
					className: "dfy-input",
					value: rot.c2cIntervalHours,
					onChange: (e) => updateRot({ c2cIntervalHours: Math.max(1, Math.min(336, Number(e.target.value) || 24)) })
				})) : h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "交接保留最近对话轮数（0-20）"), h$1("input", {
					type: "number",
					min: 0,
					max: 20,
					className: "dfy-input",
					value: rot.keepRecentTurns,
					onChange: (e) => updateRot({ keepRecentTurns: Math.max(0, Math.min(20, Number(e.target.value) || 0)) })
				})), h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "单会话消息数安全上限（0 = 不限）"), h$1("input", {
					type: "number",
					min: 0,
					max: 500,
					className: "dfy-input",
					value: rot.maxMessages,
					onChange: (e) => updateRot({ maxMessages: Math.max(0, Math.min(500, Number(e.target.value) || 0)) })
				})), h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "单会话 Token 安全上限（0 = 不限）"), h$1("input", {
					type: "number",
					min: 0,
					max: 5e5,
					step: 1e3,
					className: "dfy-input",
					value: rot.maxTokens,
					onChange: (e) => updateRot({ maxTokens: Math.max(0, Math.min(5e5, Number(e.target.value) || 0)) })
				})), rot.mode === "interval" ? h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "交接保留最近对话轮数（0-20）"), h$1("input", {
					type: "number",
					min: 0,
					max: 20,
					className: "dfy-input",
					value: rot.keepRecentTurns,
					onChange: (e) => updateRot({ keepRecentTurns: Math.max(0, Math.min(20, Number(e.target.value) || 0)) })
				})) : null), h$1(SwitchControl, {
					title: "新开前先将待整理对话蒸馏进长期知识库",
					description: "开启后会把近期对话提取成长期事实、偏好、承诺与人物印象",
					checked: rot.distillBeforeRotate,
					onChange: (checked) => void patchSettings({ rotation: { distillBeforeRotate: checked } })
				}), h$1(SwitchControl, {
					title: "定时轮转时在 QQ 聊天里发一句轻提示",
					description: "默认关闭静默翻篇，避免在群聊里刷屏打扰群友",
					checked: rot.notifyOnRotate,
					onChange: (checked) => void patchSettings({ rotation: { notifyOnRotate: checked } })
				}), h$1("div", { className: "dfy-row" }, h$1("button", {
					type: "button",
					className: "dfy-btn dfy-btn-primary",
					disabled: busy,
					onClick: () => void patchSettings({ rotation: {
						mode: rot.mode,
						dailyHour: rot.dailyHour,
						groupIntervalHours: rot.groupIntervalHours,
						c2cIntervalHours: rot.c2cIntervalHours,
						maxMessages: rot.maxMessages,
						maxTokens: rot.maxTokens,
						keepRecentTurns: rot.keepRecentTurns
					} })
				}, "保存轮转规则"), h$1("button", {
					type: "button",
					className: "dfy-btn dfy-btn-secondary",
					disabled: busy,
					onClick: async () => {
						setBusy(true);
						try {
							const res = await apiJson("conversations/rotate", {
								method: "POST",
								body: { target: "all" }
							});
							await refreshState();
							flash(`已归档并新开 ${res.rotatedCount} 个活跃会话，重点均已保留`);
						} catch (e) {
							setError(e instanceof Error ? e.message : "批量新开会话失败");
						} finally {
							setBusy(false);
						}
					}
				}, "立即归档并新开全部活跃会话"))), h$1("div", { className: "dfy-card" }, h$1("div", { className: "dfy-card-head" }, h$1("div", null, h$1("h3", { className: "dfy-card-title" }, "已接触的 QQ 会话与备注名称"), h$1("p", { className: "dfy-card-desc" }, "可设置别名，也可随时手动「归档并新开」单个群聊或私聊")), h$1("span", { className: "dfy-badge" }, `${data.conversations.length} 个会话`)), data.conversations.length === 0 ? h$1("div", { className: "dfy-hint" }, "尚未收到任何 QQ 会话消息") : h$1("div", { className: "dfy-list" }, data.conversations.map((c) => h$1("div", {
					key: c.key,
					className: "dfy-list-item"
				}, h$1("div", { style: {
					flex: 1,
					minWidth: 0
				} }, h$1("div", { className: "dfy-row" }, h$1("strong", null, c.alias || c.title || c.target), h$1("span", { className: c.active ? "dfy-badge dfy-badge-ok" : "dfy-badge dfy-badge-warn" }, c.active ? "活跃" : "已退出"), c.activeSession ? h$1("span", { className: "dfy-badge dfy-badge-brand" }, `当前 ${c.messageCount ?? 0} 条${(c.tokenCount ?? 0) > 0 ? ` · ${c.tokenCount} tok` : ""}`) : null), h$1("div", { className: "dfy-hint" }, `${c.target}${c.lastRotatedAt ? ` · 上次翻篇 ${new Date(c.lastRotatedAt).toLocaleString("zh-CN")}` : ""}`), c.handoverSummary ? h$1("div", {
					className: "dfy-hint",
					style: { marginTop: "2px" }
				}, `交接：${c.handoverSummary.slice(0, 90)}${c.handoverSummary.length > 90 ? "..." : ""}`) : null), h$1("div", {
					className: "dfy-row",
					style: { flexShrink: 0 }
				}, h$1("input", {
					type: "text",
					className: "dfy-input",
					style: { width: "150px" },
					placeholder: "备注别名...",
					value: aliasDrafts[c.target] ?? "",
					onChange: (e) => setAliasDrafts({
						...aliasDrafts,
						[c.target]: e.target.value
					})
				}), h$1("button", {
					type: "button",
					className: "dfy-btn dfy-btn-secondary dfy-btn-sm",
					onClick: async () => {
						await apiJson("conversations/alias", {
							method: "PATCH",
							body: {
								target: c.target,
								alias: aliasDrafts[c.target] || ""
							}
						});
						await refreshState();
						flash("会话备注已更新");
					}
				}, "保存备注"), h$1("button", {
					type: "button",
					className: "dfy-btn dfy-btn-primary dfy-btn-sm",
					disabled: busy,
					onClick: async () => {
						setBusy(true);
						try {
							await apiJson("conversations/rotate", {
								method: "POST",
								body: { target: c.target }
							});
							await refreshState();
							flash(`已为 ${c.alias || c.title || c.target} 归档重点并新开轻量会话`);
						} catch (e) {
							setError(e instanceof Error ? e.message : "新开会话失败");
						} finally {
							setBusy(false);
						}
					}
				}, "归档并新开")))))));
			};
			const renderSecurityTab = () => {
				const admins = data.settings.security.administrators;
				const knownUsers = data.knownUsers ?? [];
				const availableUsers = knownUsers.filter((u) => !admins.includes(u.openId));
				const saveAdmins = (nextList, okText = "管理员名单已更新") => {
					const cleaned = [...new Set(nextList.map((s) => s.trim()).filter(Boolean))];
					patchSettings({ security: { administrators: cleaned } }, okText);
				};
				const labelOfAdmin = (id) => knownUsers.find((u) => u.openId === id)?.label;
				return h$1("div", { className: "dfy-card" }, h$1("div", { className: "dfy-card-head" }, h$1("div", null, h$1("h3", { className: "dfy-card-title" }, "管理员权限与跨会话边界"), h$1("p", { className: "dfy-card-desc" }, "仅名单内的管理员 OpenID 可在 QQ 对话里解锁宿主工具与自然语言修改插件配置")), h$1("span", { className: "dfy-badge dfy-badge-brand" }, `管理员 ${admins.length} 人`)), h$1("div", { className: "dfy-grid-2" }, h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "从已认识 QQ 好友中选择"), h$1("div", { className: "dfy-row" }, h$1("select", {
					className: "dfy-select",
					style: { flex: 1 },
					value: selectedAdminFriend,
					onChange: (e) => setSelectedAdminFriend(e.target.value)
				}, h$1("option", { value: "" }, availableUsers.length ? "选择好友添加为管理员..." : "暂无未添加的已知好友"), availableUsers.map((u) => h$1("option", {
					key: u.openId,
					value: u.openId
				}, u.label))), h$1("button", {
					type: "button",
					className: "dfy-btn dfy-btn-primary",
					disabled: busy || !selectedAdminFriend,
					onClick: () => {
						if (!selectedAdminFriend) return;
						saveAdmins([...admins, selectedAdminFriend], "已添加好友为管理员");
						setSelectedAdminFriend("");
					}
				}, "添加选中好友"))), h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "手动输入 QQ OpenID 添加"), h$1("div", { className: "dfy-row" }, h$1("input", {
					type: "text",
					className: "dfy-input",
					style: { flex: 1 },
					placeholder: "输入用户的 QQ user_openid",
					value: manualAdminOpenId,
					onChange: (e) => setManualAdminOpenId(e.target.value)
				}), h$1("button", {
					type: "button",
					className: "dfy-btn dfy-btn-secondary",
					disabled: busy || !manualAdminOpenId.trim(),
					onClick: () => {
						const id = manualAdminOpenId.trim();
						if (!id) return;
						saveAdmins([...admins, id], "已添加管理员 OpenID");
						setManualAdminOpenId("");
					}
				}, "添加 OpenID")))), admins.length === 0 ? h$1("div", { className: "dfy-hint" }, "当前尚未配置管理员（可在上方下拉选择已私聊/群聊过的好友，或手动输入 OpenID）。") : h$1("div", { className: "dfy-list" }, admins.map((id) => {
					const label = labelOfAdmin(id);
					return h$1("div", {
						key: id,
						className: "dfy-list-item"
					}, h$1("div", { style: {
						minWidth: 0,
						flex: 1
					} }, label ? h$1("div", { style: { fontWeight: 500 } }, label) : null, h$1("div", {
						className: "dfy-hint",
						style: {
							fontFamily: "monospace",
							wordBreak: "break-all"
						}
					}, id)), h$1("button", {
						type: "button",
						className: "dfy-btn dfy-btn-danger dfy-btn-sm",
						disabled: busy,
						onClick: () => saveAdmins(admins.filter((x) => x !== id), "已移除管理员")
					}, "移除"));
				})), h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "新建与恢复对话的默认权限模式"), h$1("select", {
					className: "dfy-select",
					value: data.settings.security.defaultPermissionMode ?? "danger-full-access",
					onChange: (e) => void patchSettings({ security: { defaultPermissionMode: e.target.value } }, "默认对话权限模式已更新（新建或下次进入对话生效）")
				}, h$1("option", { value: "danger-full-access" }, "完全权限（推荐，解除工作区只读限制）"), h$1("option", { value: "workspace-write" }, "工作区内修改"), h$1("option", { value: "read-only" }, "仅可查看")), h$1("div", { className: "dfy-hint" }, "控制所有 QQ 私聊、群聊对话创建/恢复时默认使用的 DSH 会话权限预设")), h$1(SwitchControl, {
					title: "允许在对话中跨 QQ 会话读取记录",
					description: "开启后可通过 qq_read_chat 回忆其他群聊或私聊的上下文",
					checked: data.settings.conversations.allowCrossRead,
					onChange: (checked) => void patchSettings({ conversations: { allowCrossRead: checked } })
				}), h$1(SwitchControl, {
					title: "允许在对话中向其他 QQ 会话发消息",
					description: "开启后被拜托“帮我跟某人/某群说一声”时可直接跨会话传递",
					checked: data.settings.conversations.allowCrossSend,
					onChange: (checked) => void patchSettings({ conversations: { allowCrossSend: checked } })
				}));
			};
			const renderBackupTab = () => {
				const anyClearSelected = clearOpts.conversations || clearOpts.knowledge || clearOpts.people || clearOpts.mediaCache;
				return h$1("div", { style: {
					display: "flex",
					flexDirection: "column",
					gap: "14px"
				} }, h$1("div", { className: "dfy-card" }, h$1("div", { className: "dfy-card-head" }, h$1("div", null, h$1("h3", { className: "dfy-card-title" }, "清除对话与知识库数据（保留全部配置）"), h$1("p", { className: "dfy-card-desc" }, "仅清理历史聊天记录、记忆知识库与临时缓存；QQ 绑定、模型/语音/轮转/自主生活配置、人设形象、表情包、管理员与 API 密钥均完整保留")), h$1("span", { className: "dfy-badge dfy-badge-warn" }, "保留配置")), h$1(SwitchControl, {
					title: "对话会话与聊天历史",
					description: "重置所有 QQ 群聊/私聊及自主生活会话上下文，清空活跃会话与执行记录",
					checked: clearOpts.conversations,
					onChange: (checked) => {
						setConfirmClear(false);
						setClearOpts({
							...clearOpts,
							conversations: checked
						});
					}
				}), h$1(SwitchControl, {
					title: "知识库与长期记忆",
					description: "清除已提炼的长期记忆、对话情节流、待整理缓冲与翻篇交接备忘",
					checked: clearOpts.knowledge,
					onChange: (checked) => {
						setConfirmClear(false);
						setClearOpts({
							...clearOpts,
							knowledge: checked
						});
					}
				}), h$1(SwitchControl, {
					title: "人物档案与群成员",
					description: "清除所有认识的朋友印象档案、多端 OpenID 关联及群内发言成员列表",
					checked: clearOpts.people,
					onChange: (checked) => {
						setConfirmClear(false);
						setClearOpts({
							...clearOpts,
							people: checked
						});
					}
				}), h$1(SwitchControl, {
					title: "QQ 聊天附件缓存",
					description: "清理收发图片/语音/文件下载缓存（不影响统一形象照与收藏表情包库）",
					checked: clearOpts.mediaCache,
					onChange: (checked) => {
						setConfirmClear(false);
						setClearOpts({
							...clearOpts,
							mediaCache: checked
						});
					}
				}), confirmClear ? h$1("div", { className: "dfy-toast dfy-toast-err" }, h$1("span", null, "确认立即清除所选数据？清除后无法恢复（所有设置、人设与密钥将完整保留）。"), h$1("div", {
					className: "dfy-row",
					style: { flexShrink: 0 }
				}, h$1("button", {
					type: "button",
					className: "dfy-btn dfy-btn-danger dfy-btn-sm",
					disabled: busy || !anyClearSelected,
					onClick: async () => {
						setBusy(true);
						try {
							const res = await apiJson("data/clear", {
								method: "POST",
								body: clearOpts
							});
							setConfirmClear(false);
							await Promise.all([refreshState(), refreshMemoryData("")]);
							const c = res.cleared;
							flash(`已清除数据并保留全部配置：会话 ${c.conversations}（${c.sessions} 个上下文）、记忆 ${c.memories}、情节 ${c.episodes}、交接 ${c.handovers}、人物 ${c.people}、附件缓存 ${c.mediaFiles}`);
						} catch (e) {
							setError(e instanceof Error ? e.message : "清除数据失败");
						} finally {
							setBusy(false);
						}
					}
				}, "确认立即清除"), h$1("button", {
					type: "button",
					className: "dfy-btn dfy-btn-secondary dfy-btn-sm",
					disabled: busy,
					onClick: () => setConfirmClear(false)
				}, "取消"))) : h$1("div", { className: "dfy-row" }, h$1("button", {
					type: "button",
					className: "dfy-btn dfy-btn-danger",
					disabled: busy || !anyClearSelected,
					onClick: () => setConfirmClear(true)
				}, "清除所选数据"))), h$1("div", { className: "dfy-card" }, h$1("div", null, h$1("h3", { className: "dfy-card-title" }, "全量加密备份与恢复 (.zeta2)"), h$1("p", { className: "dfy-card-desc" }, "采用 AES-256-GCM 加密并导出人设、形象照、共享表情库、SQLite 统一记忆与相关会话")), h$1("div", { className: "dfy-field" }, h$1("label", { className: "dfy-label" }, "备份加密 / 解密密码"), h$1("input", {
					type: "password",
					className: "dfy-input",
					placeholder: "请输入不少于 4 位的密码（导出与恢复均需填写）",
					value: backupPass,
					onChange: (e) => setBackupPass(e.target.value)
				})), h$1("div", { className: "dfy-row" }, h$1("button", {
					type: "button",
					className: "dfy-btn dfy-btn-primary",
					onClick: async () => {
						try {
							const res = await apiJson("backup/export", {
								method: "POST",
								body: { passphrase: backupPass }
							});
							downloadBase64File(res.fileName, res.dataBase64);
							flash(`已导出加密备份（共 ${res.entryCount} 项，含一致 SQLite 记忆快照）`);
						} catch (e) {
							setError(e instanceof Error ? e.message : "导出失败");
						}
					}
				}, "导出加密备份 (.zeta2)"), h$1("label", { className: "dfy-btn dfy-btn-secondary dfy-file-label" }, "选择 .zeta2 档案校验并恢复", h$1("input", {
					type: "file",
					accept: ".zeta2",
					onChange: async (e) => {
						const file = e.target.files?.[0];
						if (!file) return;
						try {
							const dataBase64 = await fileToBase64(file);
							const info = await apiJson("backup/inspect", {
								method: "POST",
								body: {
									dataBase64,
									passphrase: backupPass
								}
							});
							setBackupInfo(`档案校验通过，包含 ${info.entryCount} 项内容`);
							const restored = await apiJson("backup/restore", {
								method: "POST",
								body: {
									dataBase64,
									passphrase: backupPass
								}
							});
							flash(restored.requiresRestart ? "恢复完成！请重启 DeepSeek Harness 以加载恢复的数据。" : "恢复完成！");
						} catch (err) {
							setError(err instanceof Error ? err.message : "备份校验或恢复失败");
						}
					}
				}))), backupInfo ? h$1("div", { className: "dfy-hint" }, backupInfo) : null));
			};
			return h$1("div", { className: "dfy-root" }, h$1("div", { className: "dfy-hero" }, h$1("div", { className: "dfy-hero-main" }, h$1("div", { className: "dfy-avatar" }, photoDataUrl ? h$1("img", {
				src: photoDataUrl,
				alt: data.identity.name
			}) : h$1(BigFishEmblem, { size: 26 })), h$1("div", { style: { minWidth: 0 } }, h$1("h2", { className: "dfy-hero-title" }, h$1("span", null, data.identity.name), h$1("span", { className: "dfy-badge dfy-badge-brand" }, `大肥鱼 · r${data.identity.revision}`)), h$1("p", { className: "dfy-hero-sub" }, data.identity.mood || "正在保持活跃，随时可以聊天"))), h$1("div", { className: "dfy-hero-badges" }, h$1("span", { className: data.qqConnection?.status === "connected" ? "dfy-badge dfy-badge-ok" : data.qqConnection?.status === "connecting" ? "dfy-badge dfy-badge-brand" : "dfy-badge dfy-badge-warn" }, data.qqConnection?.status === "connected" ? "QQ：已连接" : data.qqConnection?.status === "connecting" ? "QQ：连接中" : data.qqConnection?.status === "error" || data.qqConnection?.status === "disconnected" ? "QQ：连接异常" : "QQ：未连接"), h$1("span", { className: "dfy-badge" }, `人物 ${peopleCount}`), h$1("span", { className: "dfy-badge" }, `记忆 ${memoryCount}`), h$1("span", { className: data.life.running ? "dfy-badge dfy-badge-brand" : data.life.enabled ? "dfy-badge dfy-badge-ok" : "dfy-badge" }, `自主生活：${data.life.running ? "活动中" : data.life.enabled ? "已启用" : "未启用"}`))), h$1("div", {
				className: "dfy-tabs",
				role: "tablist"
			}, TABS.map((item) => h$1("button", {
				key: item.id,
				type: "button",
				role: "tab",
				"aria-selected": tab === item.id,
				"data-active": tab === item.id ? "true" : "false",
				className: "dfy-tab",
				onClick: () => setTab(item.id)
			}, item.label))), notice ? h$1("div", { className: "dfy-toast dfy-toast-ok" }, h$1("span", null, notice), h$1("button", {
				type: "button",
				className: "dfy-btn dfy-btn-sm",
				onClick: () => setNotice("")
			}, "×")) : null, error ? h$1("div", { className: "dfy-toast dfy-toast-err" }, h$1("span", null, error), h$1("button", {
				type: "button",
				className: "dfy-btn dfy-btn-sm",
				onClick: () => setError("")
			}, "×")) : null, tab === "identity" ? renderIdentityTab() : tab === "memory" ? renderMemoryTab() : tab === "life" ? renderLifeTab() : tab === "memes" ? renderMemesTab() : tab === "speech" ? renderSpeechTab() : tab === "creative" ? renderCreativeTab() : tab === "qq" ? renderQqTab() : tab === "security" ? renderSecurityTab() : renderBackupTab());
		}
		// src/client/index.ts
		const h = react.default.createElement;
		function BigFishIcon(props = {}) {
			return h(BigFishEmblem, { size: props.size ?? 16 });
		}
		function MainCompanionView() {
			return h("div", { style: {
				padding: "24px 32px 48px",
				height: "100%",
				overflowY: "auto",
				boxSizing: "border-box"
			} }, h("div", { style: {
				maxWidth: "940px",
				margin: "0 auto"
			} }, h(CompanionPanel)));
		}
		function DetailSettings(props = {}) {
			if (props.view === "summary") return h("span", null, "大肥鱼 · 1.0.2");
			return h(CompanionPanel);
		}
		const name = "dsh-feiyu-zeta";
		const inject = ["slots"];
		function apply(ctx) {
			const slots = ctx.slots;
			if (!slots?.inject || !slots?.register) return;
			slots.inject("sidebar.panellist", () => slots.register({
				name: "sidebar.panellist",
				id: "dsh-feiyu-zeta",
				order: 35,
				label: "大肥鱼"
			}, BigFishIcon));
			slots.inject("main", () => slots.register({
				name: "main",
				key: "dsh-feiyu-zeta"
			}, MainCompanionView));
			slots.inject("plugins.bundle.config", () => slots.register({
				name: "plugins.bundle.config",
				key: "dsh-feiyu-zeta"
			}, DetailSettings));
			slots.inject("settings.section", () => slots.register({
				name: "settings.section",
				id: "dsh-feiyu-zeta",
				order: 25,
				label: "大肥鱼"
			}, CompanionPanel));
			slots.inject("settings.plugins.tab", () => slots.register({
				name: "settings.plugins.tab",
				id: "dsh-feiyu-zeta",
				order: 20,
				label: "大肥鱼"
			}, CompanionPanel));
		}
		exports.apply = apply;
		exports.inject = inject;
		exports.name = name;
		return module.exports;
	}
});

//# sourceMappingURL=client.js.map