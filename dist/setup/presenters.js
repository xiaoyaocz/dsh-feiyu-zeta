export function redactPluginConfig(config) {
    return {
        ...config,
        appSecret: config.appSecret ? '********' : '',
        hasAppSecret: Boolean(config.appSecret?.trim()),
    };
}
//# sourceMappingURL=presenters.js.map