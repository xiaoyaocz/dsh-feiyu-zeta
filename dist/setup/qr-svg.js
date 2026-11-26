import QRCode from 'qrcode';
export async function renderQrSvg(url) {
    return QRCode.toString(url, {
        type: 'svg',
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {
            dark: '#111827',
            light: '#ffffff',
        },
    });
}
//# sourceMappingURL=qr-svg.js.map