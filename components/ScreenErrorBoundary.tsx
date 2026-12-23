import React from 'react';
import { View, Text, TouchableOpacity, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface Props {
  children: React.ReactNode;
  screenName?: string;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

const UI_CACHE_KEYS = [
  '@dashboard_data_v2',
  '@app_service_customs_cache',
  '@app_hidden_features_cache',
  '@user_custom_quick_actions_v2',
  '@cached_app_settings_v2',
  'data_favorites',
];

export default class ScreenErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error(`[ScreenErrorBoundary:${this.props.screenName || 'Screen'}]`, error, info?.componentStack);
  }

  handleReload = async () => {
    // Clear potentially corrupted UI caches only (never clear Supabase auth session!)
    try {
      await Promise.all(UI_CACHE_KEYS.map((k) => AsyncStorage.removeItem(k).catch(() => {})));
    } catch (_) {}

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      try {
        if ('serviceWorker' in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map((r) => r.unregister().catch(() => {})));
        }
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(keys.map((k) => caches.delete(k).catch(() => {})));
        }
      } catch (_) {}
      this.setState({ hasError: false, errorMessage: '' });
      try {
        window.location.reload();
      } catch (_) {}
      return;
    }

    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <View
          style={{
            flex: 1,
            backgroundColor: '#060D21',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
          }}
        >
          <View
            style={{
              width: '100%',
              maxWidth: 380,
              backgroundColor: '#0D1B3E',
              borderRadius: 22,
              padding: 22,
              borderWidth: 1.5,
              borderColor: 'rgba(245, 166, 35, 0.5)',
              alignItems: 'center',
            }}
          >
            <View
              style={{
                width: 56,
                height: 56,
                borderRadius: 28,
                backgroundColor: 'rgba(245, 166, 35, 0.16)',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 14,
              }}
            >
              <Ionicons name="refresh-circle" size={32} color="#F5A623" />
            </View>
            <Text style={{ fontSize: 17, fontWeight: '900', color: '#FFFFFF', textAlign: 'center', marginBottom: 6 }}>
              {this.props.screenName || 'Page'} Needs Refresh
            </Text>
            <Text style={{ fontSize: 12.5, color: '#CBD5E1', textAlign: 'center', lineHeight: 18, marginBottom: 12 }}>
              Something interrupted loading this screen. Tap below to clear cache and reload cleanly.
            </Text>
            {this.state.errorMessage ? (
              <Text
                style={{
                  fontSize: 10.5,
                  color: '#FDE68A',
                  backgroundColor: 'rgba(255,255,255,0.06)',
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 8,
                  marginBottom: 16,
                  textAlign: 'center',
                }}
                numberOfLines={4}
              >
                {this.state.errorMessage}
              </Text>
            ) : null}
            <TouchableOpacity
              onPress={this.handleReload}
              activeOpacity={0.85}
              style={{
                width: '100%',
                backgroundColor: '#F5A623',
                paddingVertical: 12,
                borderRadius: 14,
                alignItems: 'center',
              }}
            >
              <Text style={{ fontSize: 13.5, fontWeight: '900', color: '#060D21' }}>Clear Cache & Reload</Text>
            </TouchableOpacity>
          </View>
        </View>
      );
    }

    return this.props.children;
  }
}
