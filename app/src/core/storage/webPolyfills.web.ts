import { Alert, type AlertButton } from 'react-native';

const RESPONSIVE_STYLE_ID = 'mimamori-web-responsive';

if (typeof document !== 'undefined' && !document.getElementById(RESPONSIVE_STYLE_ID)) {
  const style = document.createElement('style');
  style.id = RESPONSIVE_STYLE_ID;
  style.textContent = `
    html, body, #root {
      height: 100%;
      width: 100%;
      margin: 0;
      padding: 0;
      overflow: hidden;
      background-color: #DCE5DF;
    }

    #mimamori-phone-frame ::-webkit-scrollbar,
    [aria-modal="true"] ::-webkit-scrollbar {
      width: 5px;
      height: 5px;
    }

    #mimamori-phone-frame ::-webkit-scrollbar-thumb,
    [aria-modal="true"] ::-webkit-scrollbar-thumb {
      background: rgba(28, 43, 35, 0.22);
      border-radius: 999px;
    }

    @media (min-width: 520px) {
      #mimamori-web-backdrop {
        padding: 16px;
        align-items: center;
        justify-content: center;
        background: radial-gradient(circle at top, #ECF2EE 0%, #D4DFD8 100%);
      }

      #mimamori-phone-frame {
        width: 100% !important;
        max-width: 430px !important;
        height: min(880px, calc(100dvh - 32px)) !important;
        max-height: min(880px, calc(100dvh - 32px)) !important;
        flex: none !important;
        border-radius: 32px;
        border: 1px solid rgba(28, 43, 35, 0.14);
        box-shadow: 0 24px 64px rgba(15, 23, 42, 0.18);
        overflow: hidden;
      }

      [aria-modal="true"] {
        left: 0 !important;
        right: 0 !important;
        top: 0 !important;
        bottom: 0 !important;
        margin: auto !important;
        width: min(430px, 100vw) !important;
        height: min(880px, calc(100dvh - 32px)) !important;
        max-height: min(880px, calc(100dvh - 32px)) !important;
        border-radius: 32px !important;
        overflow: hidden !important;
      }
    }
  `;
  document.head.appendChild(style);
}

// react-native-web leaves Alert.alert as a no-op; bridge it to browser dialogs so confirmations work.
Alert.alert = (title?: string, message?: string, buttons?: AlertButton[]) => {
  if (typeof window === 'undefined') return;
  const text = [title, message].filter(Boolean).join('\n\n');
  const list = buttons?.length ? buttons : undefined;

  if (list && list.length > 1) {
    const cancel = list.find((b) => b.style === 'cancel');
    const action = list.find((b) => b.style !== 'cancel') ?? list[list.length - 1];
    if (window.confirm(text)) {
      action?.onPress?.();
    } else {
      cancel?.onPress?.();
    }
    return;
  }

  window.alert(text);
  list?.[0]?.onPress?.();
};
