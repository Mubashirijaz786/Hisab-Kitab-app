import { Alert as RNAlert } from 'react-native';

export interface AlertButton {
  text?: string;
  onPress?: () => void;
  style?: 'default' | 'cancel' | 'destructive';
}

export interface AlertData {
  id: string;
  title: string;
  message?: string;
  buttons?: AlertButton[];
  type?: 'success' | 'danger' | 'warning' | 'info';
}

type AlertListener = (data: AlertData | null) => void;

let currentListener: AlertListener | null = null;

export const setAlertListener = (listener: AlertListener | null) => {
  currentListener = listener;
};

export const showCustomAlert = (
  title: string,
  message?: string,
  buttons?: AlertButton[]
) => {
  if (currentListener) {
    const combined = `${title || ''} ${message || ''}`.toLowerCase();
    let type: 'success' | 'danger' | 'warning' | 'info' = 'info';

    if (
      combined.includes('error') ||
      combined.includes('failed') ||
      combined.includes('invalid') ||
      combined.includes('rejected') ||
      combined.includes('password')
    ) {
      type = 'danger';
    } else if (
      combined.includes('warning') ||
      combined.includes('required') ||
      combined.includes('notice') ||
      combined.includes('dispute') ||
      combined.includes('needed')
    ) {
      type = 'warning';
    } else if (
      combined.includes('success') ||
      combined.includes('confirmed') ||
      combined.includes('connected') ||
      combined.includes('recorded') ||
      combined.includes('settled') ||
      combined.includes('added') ||
      combined.includes('sent')
    ) {
      type = 'success';
    }

    currentListener({
      id: Math.random().toString(),
      title,
      message,
      buttons,
      type,
    });
  } else {
    // Fallback to native alert if modal is not yet mounted
    RNAlert.alert(title, message, buttons);
  }
};

/**
 * Automatically hook React Native's Alert.alert to render our sleek, modern UI modals
 */
export const installAlertOverride = () => {
  (RNAlert as any).alert = (
    title: string,
    message?: string,
    buttons?: AlertButton[],
    _options?: any
  ) => {
    showCustomAlert(title, message, buttons);
  };
};
