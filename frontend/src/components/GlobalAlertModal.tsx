import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  TouchableWithoutFeedback,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, SHADOWS } from '../constants/theme';
import {
  AlertData,
  AlertButton,
  setAlertListener,
  installAlertOverride,
} from '../utils/customAlert';

// Automatically install global Alert.alert override
installAlertOverride();

export const GlobalAlertModal: React.FC = () => {
  const [alertData, setAlertData] = useState<AlertData | null>(null);

  useEffect(() => {
    setAlertListener((data) => {
      setAlertData(data);
    });
    return () => {
      setAlertListener(null);
    };
  }, []);

  if (!alertData) return null;

  const { title, message, buttons, type = 'info' } = alertData;

  const handleClose = () => {
    setAlertData(null);
  };

  const handleButtonPress = (btn?: AlertButton) => {
    handleClose();
    if (btn && btn.onPress) {
      setTimeout(() => {
        btn.onPress!();
      }, 50);
    }
  };

  const getTheme = () => {
    switch (type) {
      case 'danger':
        return {
          icon: 'alert-circle' as const,
          iconColor: '#DC2626',
          badgeBg: '#FEE2E2',
          btnBg: '#DC2626',
        };
      case 'warning':
        return {
          icon: 'warning' as const,
          iconColor: '#D97706',
          badgeBg: '#FEF3C7',
          btnBg: '#D97706',
        };
      case 'success':
        return {
          icon: 'checkmark-circle' as const,
          iconColor: '#16A34A',
          badgeBg: '#DCFCE7',
          btnBg: '#16A34A',
        };
      case 'info':
      default:
        return {
          icon: 'information-circle' as const,
          iconColor: '#2563EB',
          badgeBg: '#EFF6FF',
          btnBg: '#1E293B',
        };
    }
  };

  const theme = getTheme();
  const renderedButtons: AlertButton[] =
    buttons && buttons.length > 0 ? buttons : [{ text: 'OK', style: 'default' }];

  return (
    <Modal
      visible={!!alertData}
      transparent
      animationType="fade"
      statusBarTranslucent={true}
      onRequestClose={handleClose}
    >
      <TouchableWithoutFeedback onPress={renderedButtons.length === 1 ? handleClose : undefined}>
        <View style={styles.overlay}>
          <TouchableWithoutFeedback onPress={() => {}}>
            <View style={[styles.card, SHADOWS.md]}>
              {/* Centered Top Icon Badge */}
              <View style={[styles.iconBadge, { backgroundColor: theme.badgeBg }]}>
                <Ionicons name={theme.icon} size={32} color={theme.iconColor} />
              </View>

              {/* Title & Body Message */}
              {!!title && <Text style={styles.title}>{title}</Text>}
              {!!message && (
                <ScrollView style={{ maxHeight: 180 }} showsVerticalScrollIndicator={false}>
                  <Text style={styles.message}>{message}</Text>
                </ScrollView>
              )}

              {/* Action Buttons */}
              <View
                style={[
                  styles.btnContainer,
                  renderedButtons.length > 2 && { flexDirection: 'column' },
                ]}
              >
                {renderedButtons.map((btn, index) => {
                  const isCancel = btn.style === 'cancel';
                  const isDestructive = btn.style === 'destructive';

                  let btnStyle = [
                    styles.baseBtn,
                    renderedButtons.length === 2 && styles.halfBtn,
                    {
                      backgroundColor: isCancel
                        ? '#F1F5F9'
                        : isDestructive
                        ? '#FEE2E2'
                        : theme.btnBg,
                    },
                  ];

                  let textStyle = [
                    styles.btnText,
                    {
                      color: isCancel
                        ? '#475569'
                        : isDestructive
                        ? '#DC2626'
                        : '#FFFFFF',
                    },
                  ];

                  return (
                    <TouchableOpacity
                      key={index}
                      style={btnStyle}
                      onPress={() => handleButtonPress(btn)}
                      activeOpacity={0.8}
                    >
                      <Text style={textStyle}>{btn.text || 'OK'}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    width: '100%',
    maxWidth: 340,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  iconBadge: {
    width: 60,
    height: 60,
    borderRadius: 30,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
    textAlign: 'center',
    marginBottom: 8,
    letterSpacing: -0.2,
  },
  message: {
    fontSize: 14,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
    paddingHorizontal: 4,
  },
  btnContainer: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    justifyContent: 'center',
    marginTop: 4,
  },
  baseBtn: {
    flex: 1,
    minHeight: 46,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  halfBtn: {
    flex: 1,
  },
  btnText: {
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
});
