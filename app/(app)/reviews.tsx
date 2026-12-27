import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  StyleSheet,
  Image,
  Linking,
  Animated,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { supabase } from '../../services/supabase';
import { reviewsService, Review } from '../../services/reviews';
import { useAppSettings } from '../../hooks/useAppSettings';
import NinFlagshipHeader from '../../components/nin/NinFlagshipHeader';
import {
  useNinSpotlightGuide,
  NinSpotlightGuideOverlay,
  NinTourStep,
} from '../../components/nin/NinSpotlightGuide';

export type ReviewItem = Review;

const L = {
  bg: '#F4F7FB',
  card: '#FFFFFF',
  cardBorder: '#E2E8F0',
  navy: '#0A1628',
  navyMid: '#132645',
  gold: '#D4A017',
  goldAmber: '#F59E0B',
  goldDk: '#92400E',
  goldLight: '#FEF3C7',
  emerald: '#10B981',
  emeraldBg: '#ECFDF5',
  emeraldDk: '#065F46',
  coral: '#EF4444',
  coralBg: '#FFF1F2',
  textPrimary: '#0A1628',
  textSecondary: '#475569',
  textMuted: '#64748B',
};

const CATEGORIES = [
  'All',
  'CAC Services',
  'Social Boost',
  'Data Bundles',
  'Airtime & Cable',
  'General Support',
];

const REVIEWS_TOUR_STEPS: NinTourStep[] = [
  {
    key: 'wallet',
    icon: 'star',
    accent: ['#D4A017', '#F59E0B'],
    accentColor: '#D4A017',
    tag: 'VERIFIED TRUST',
    title: 'Real Customer Voices',
    desc: 'Every review comes from verified Abu Mafhal Hub customers across Data, Airtime, NIN, BVN, CAC, and Wallet services.',
  },
  {
    key: 'pass',
    icon: 'ribbon',
    accent: ['#10B981', '#059669'],
    accentColor: '#10B981',
    tag: 'TAP TO FLIP',
    title: '3D Rating Scoreboard Pass',
    desc: 'Inspect live 5-star rating breakdowns, tap Write a Review to share your experience, or flip the card to rate us on Google Play Store.',
  },
  {
    key: 'feed',
    icon: 'chatbubbles',
    accent: ['#0284C7', '#0369A1'],
    accentColor: '#0284C7',
    tag: 'INTERACTIVE FEED',
    title: 'Filter & Upvote Helpful Reviews',
    desc: 'Filter by service category or star rating and tap Helpful on reviews that guided you best.',
    finishLabel: 'Explore Reviews',
  },
];

export default function ReviewsScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isTabletOrDesktop = width >= 768;
  const { settings } = useAppSettings();

  const [walletBalance, setWalletBalance] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedStarFilter, setSelectedStarFilter] = useState<number | null>(null);

  // Write Review Modal state
  const [modalVisible, setModalVisible] = useState(false);
  const [newRating, setNewRating] = useState(5);
  const [newCategory, setNewCategory] = useState('General Support');
  const [newComment, setNewComment] = useState('');
  const [userName, setUserName] = useState('');
  const [userAvatar, setUserAvatar] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [likedReviews, setLikedReviews] = useState<Record<string, boolean>>({});
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [isFlipped, setIsFlipped] = useState(false);
  const flipAnim = useRef(new Animated.Value(0)).current;
  const entranceAnim = useRef(new Animated.Value(0)).current;
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Luminous 3D Frosted-Glass Spotlight Guide
  const guide = useNinSpotlightGuide('@reviews_hub_spotlight_v1', REVIEWS_TOUR_STEPS);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(null), 2400);
  }, []);

  const fetchReviews = useCallback(async (showLoader = true) => {
    try {
      if (showLoader) setLoading(true);
      const data = await reviewsService.getAll(false);
      setReviews(data);
    } catch (e) {
      console.log('Error in fetchReviews:', e);
    } finally {
      if (showLoader) setLoading(false);
    }
  }, []);

  const fetchUserProfile = useCallback(async () => {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('full_name, avatar_url, role, balance')
          .eq('id', user.id)
          .maybeSingle();
        if (profile) {
          if (profile.full_name) setUserName(profile.full_name);
          if (profile.avatar_url) setUserAvatar(profile.avatar_url);
          if (profile.role === 'admin' || profile.role === 'super_admin') setIsAdmin(true);
          setWalletBalance(Number(profile.balance || 0));
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    fetchReviews();
    fetchUserProfile();

    Animated.spring(entranceAnim, {
      toValue: 1,
      friction: 8,
      tension: 50,
      useNativeDriver: true,
    }).start();

    const channel = supabase
      .channel('public:reviews:user')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'reviews' }, () => {
        fetchReviews(false);
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [fetchReviews, fetchUserProfile, entranceAnim]);

  const toggleFlipPass = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    const next = !isFlipped;
    setIsFlipped(next);
    Animated.spring(flipAnim, {
      toValue: next ? 1 : 0,
      friction: 7,
      tension: 55,
      useNativeDriver: true,
    }).start();
  };

  const frontRotateY = flipAnim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  const backRotateY = flipAnim.interpolate({ inputRange: [0, 1], outputRange: ['180deg', '360deg'] });
  const frontOpacity = flipAnim.interpolate({ inputRange: [0, 0.45, 0.55, 1], outputRange: [1, 1, 0, 0] });
  const backOpacity = flipAnim.interpolate({ inputRange: [0, 0.45, 0.55, 1], outputRange: [0, 0, 1, 1] });

  const handleLike = (id: string) => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    setLikedReviews((prev) => {
      const nextLiked = !prev[id];
      setReviews((current) =>
        current.map((item) => {
          if (item.id === id) {
            const newLikes = Math.max(0, (item.likes_count || 0) + (nextLiked ? 1 : -1));
            reviewsService.like(id, newLikes).catch(console.warn);
            return { ...item, likes_count: newLikes };
          }
          return item;
        })
      );
      return { ...prev, [id]: nextLiked };
    });
  };

  const handlePostReview = async () => {
    if (!newComment.trim()) {
      Alert.alert('Missing Review', 'Please write a short comment about your experience.');
      return;
    }

    try {
      setSubmitting(true);
      const {
        data: { user },
      } = await supabase.auth.getUser();

      const createdReview = await reviewsService.create({
        user_id: user?.id || null,
        user_name: userName.trim() || 'Valued Customer',
        avatar_url: userAvatar || undefined,
        rating: newRating,
        category: newCategory,
        comment: newComment.trim(),
        likes_count: 0,
        verified: true,
        is_hidden: false,
        is_featured: false,
      });

      setReviews((prev) => [createdReview, ...prev.filter((r) => r.id !== createdReview.id)]);
      setModalVisible(false);
      setNewComment('');
      setNewRating(5);
      showToast('Thank you! Your review is now live ⭐');
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Failed to submit review');
    } finally {
      setSubmitting(false);
    }
  };

  const executeDeleteReview = async (id: string) => {
    setReviews((prev) => prev.filter((r) => r.id !== id));
    setPendingDeleteId(null);
    try {
      await reviewsService.delete(id);
      showToast('Review deleted');
    } catch (e: any) {
      Alert.alert('Delete Failed', e?.message || 'Could not delete review.');
      fetchReviews(false);
    }
  };

  const handleDeleteReview = (id: string) => {
    if (Platform.OS === 'web') {
      if (pendingDeleteId === id) {
        executeDeleteReview(id);
      } else {
        setPendingDeleteId(id);
        showToast('Tap delete again to remove review');
        setTimeout(() => setPendingDeleteId((cur) => (cur === id ? null : cur)), 3500);
      }
      return;
    }

    Alert.alert('Delete Review', 'Are you sure you want to delete this review?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => executeDeleteReview(id) },
    ]);
  };

  const openPlayStore = () => {
    const url =
      settings?.play_store_url ||
      'https://play.google.com/store/apps/details?id=com.muhammmadsaniishaq.abumafhalsub';
    Linking.openURL(url).catch(() => showToast('Unable to open Play Store link'));
  };

  const filteredReviews = reviews.filter((item) => {
    const matchesCategory =
      selectedCategory === 'All' || item.category.toLowerCase() === selectedCategory.toLowerCase();
    const matchesStar = selectedStarFilter === null || item.rating === selectedStarFilter;
    return matchesCategory && matchesStar;
  });

  const totalCount = reviews.length;
  const avgRating =
    totalCount > 0
      ? (reviews.reduce((acc, r) => acc + r.rating, 0) / totalCount).toFixed(1)
      : '5.0';
  const fiveStarCount = reviews.filter((r) => r.rating === 5).length;
  const fourStarCount = reviews.filter((r) => r.rating === 4).length;
  const threeOrBelowCount = reviews.filter((r) => r.rating <= 3).length;

  return (
    <View style={s.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="light" />

      {/* Flagship 3D Motion Navy & Gold Header */}
      <NinFlagshipHeader
        title="Customer Reviews"
        badge={`${avgRating} ★ LIVE`}
        badgeColor="#FDE047"
        icon="star"
        balance={walletBalance}
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/(app)/profile'))}
        onGuidePress={guide.openGuide}
        walletRef={guide.registerTarget('wallet')}
        walletAnimStyle={guide.getSpotlightAnimStyle('wallet')}
        onHeaderLayout={(bottomY) => {
          guide.headerBottomRef.current = bottomY;
        }}
        subBar={
          <View style={s.headerSubBar}>
            <View style={s.verifiedCountChip}>
              <Ionicons name="checkmark-circle" size={12.5} color="#4ADE80" />
              <Text style={s.verifiedCountTxt}>{totalCount} Verified Ratings</Text>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {isAdmin && (
                <TouchableOpacity
                  onPress={() => router.push('/manage/reviews' as any)}
                  activeOpacity={0.85}
                  style={s.headerAdminPill}
                >
                  <Ionicons name="settings-outline" size={12} color="#FDE047" />
                  <Text style={s.headerAdminTxt}>Admin</Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                onPress={() => setModalVisible(true)}
                activeOpacity={0.85}
                style={s.headerWritePill}
              >
                <Ionicons name="create-outline" size={13} color={L.navy} />
                <Text style={s.headerWriteTxt}>Write Review</Text>
              </TouchableOpacity>
            </View>
          </View>
        }
      />

      <ScrollView
        ref={guide.scrollViewRef}
        onScroll={guide.handleScroll}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={() => fetchReviews(true)}
            tintColor={L.goldAmber}
            colors={[L.goldAmber, L.navy]}
          />
        }
        contentContainerStyle={[s.scrollContent, isTabletOrDesktop && s.desktopScrollContent]}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View
          style={{
            opacity: entranceAnim,
            transform: [
              {
                translateY: entranceAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [14, 0],
                }),
              },
            ],
          }}
        >
          {/* 1. 3D FLIPPABLE METALLIC RATING SCOREBOARD PASS */}
          <Animated.View
            ref={guide.registerTarget('pass')}
            onLayout={guide.registerLayoutY('pass')}
            style={[s.passWrapper, guide.getSpotlightAnimStyle('pass')]}
          >
            {/* FRONT FACE */}
            <Animated.View
              pointerEvents={isFlipped ? 'none' : 'auto'}
              style={[
                s.passFace,
                {
                  opacity: frontOpacity,
                  transform: [{ perspective: 1000 }, { rotateY: frontRotateY }],
                },
              ]}
            >
              <LinearGradient
                colors={['#0A1628', '#152C52', '#0B1B36']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={s.passGradient}
              >
                <View style={s.goldOrbTop} />
                <View style={s.goldTopHairline} />

                <View style={s.passTopRow}>
                  <View style={s.trustBadge}>
                    <Ionicons name="shield-checkmark" size={12} color="#4ADE80" />
                    <Text style={s.trustBadgeTxt}>VERIFIED COMMUNITY TRUST</Text>
                  </View>

                  <TouchableOpacity onPress={toggleFlipPass} activeOpacity={0.82} style={s.flipBtn}>
                    <Ionicons name="sync" size={12.5} color="#FDE68A" />
                    <Text style={s.flipBtnTxt}>Play Store</Text>
                  </TouchableOpacity>
                </View>

                <View style={s.scoreGrid}>
                  <View style={s.scoreLeft}>
                    <Text style={s.scoreHuge}>{avgRating}</Text>
                    <View style={{ flexDirection: 'row', gap: 2, marginVertical: 4 }}>
                      {[1, 2, 3, 4, 5].map((st) => (
                        <Ionicons key={st} name="star" size={13} color="#FDE047" />
                      ))}
                    </View>
                    <Text style={s.scoreMeta}>{totalCount} Reviews</Text>
                  </View>

                  <View style={s.scoreDivider} />

                  <View style={{ flex: 1, gap: 6 }}>
                    {[
                      { label: '5 ★', count: fiveStarCount, pct: totalCount ? (fiveStarCount / totalCount) * 100 : 90 },
                      { label: '4 ★', count: fourStarCount, pct: totalCount ? (fourStarCount / totalCount) * 100 : 10 },
                      { label: '≤3★', count: threeOrBelowCount, pct: totalCount ? (threeOrBelowCount / totalCount) * 100 : 0 },
                    ].map((row) => (
                      <View key={row.label} style={s.barRow}>
                        <Text style={s.barLbl}>{row.label}</Text>
                        <View style={s.barTrack}>
                          <View style={[s.barFill, { width: `${Math.max(4, Math.round(row.pct))}%` }]} />
                        </View>
                        <Text style={s.barCount}>{row.count}</Text>
                      </View>
                    ))}
                  </View>
                </View>

                <TouchableOpacity
                  onPress={() => setModalVisible(true)}
                  activeOpacity={0.86}
                  style={s.passGoldCta}
                >
                  <Ionicons name="star" size={15} color={L.navy} />
                  <Text style={s.passGoldCtaTxt}>Share Your Experience (+ Rate Us)</Text>
                </TouchableOpacity>
              </LinearGradient>
            </Animated.View>

            {/* BACK FACE: GOOGLE PLAY STORE 5-STAR RATING */}
            <Animated.View
              pointerEvents={isFlipped ? 'auto' : 'none'}
              style={[
                s.passFace,
                s.passBackFace,
                {
                  opacity: backOpacity,
                  transform: [{ perspective: 1000 }, { rotateY: backRotateY }],
                },
              ]}
            >
              <LinearGradient
                colors={['#081224', '#162C51', '#0B1A33']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[s.passGradient, { justifyContent: 'space-between' }]}
              >
                <View style={s.goldTopHairline} />

                <View style={s.passTopRow}>
                  <View style={s.trustBadge}>
                    <Ionicons name="logo-google-playstore" size={12} color="#FDE047" />
                    <Text style={[s.trustBadgeTxt, { color: '#FDE047' }]}>GOOGLE PLAY STORE</Text>
                  </View>

                  <TouchableOpacity onPress={toggleFlipPass} activeOpacity={0.82} style={s.flipBtn}>
                    <Ionicons name="sync" size={12.5} color="#FDE68A" />
                    <Text style={s.flipBtnTxt}>Rating Stats</Text>
                  </TouchableOpacity>
                </View>

                <View style={{ marginVertical: 8 }}>
                  <Text style={s.backHeading}>Love Abu Mafhal Sub?</Text>
                  <Text style={s.backDesc}>
                    Leave us a 5-star review on Google Play Store to help more Nigerians discover fast Data, Airtime, Bills & Identity services!
                  </Text>
                </View>

                <TouchableOpacity
                  onPress={openPlayStore}
                  activeOpacity={0.86}
                  style={s.passGoldCta}
                >
                  <Ionicons name="logo-google-playstore" size={16} color={L.navy} />
                  <Text style={s.passGoldCtaTxt}>Rate 5★ on Google Play</Text>
                </TouchableOpacity>
              </LinearGradient>
            </Animated.View>
          </Animated.View>

          {/* 2. CATEGORY & STAR FILTERS */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.catStrip}
            style={{ marginBottom: 10 }}
          >
            {CATEGORIES.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <TouchableOpacity
                  key={cat}
                  onPress={() => setSelectedCategory(cat)}
                  activeOpacity={0.8}
                  style={[s.catChip3D, active && s.catChipActive]}
                >
                  <Text style={[s.catChipTxt, active && s.catChipTxtActive]}>{cat}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <View style={s.starFilterRow}>
            <TouchableOpacity
              onPress={() => setSelectedStarFilter(null)}
              activeOpacity={0.8}
              style={[s.starPill3D, selectedStarFilter === null && s.starPillActive]}
            >
              <Text style={[s.starPillTxt, selectedStarFilter === null && s.starPillTxtActive]}>
                All Stars
              </Text>
            </TouchableOpacity>
            {[5, 4, 3].map((st) => {
              const active = selectedStarFilter === st;
              return (
                <TouchableOpacity
                  key={st}
                  onPress={() => setSelectedStarFilter(active ? null : st)}
                  activeOpacity={0.8}
                  style={[s.starPill3D, active && s.starPillActive]}
                >
                  <Ionicons name="star" size={11} color={active ? L.navy : '#F59E0B'} />
                  <Text style={[s.starPillTxt, active && s.starPillTxtActive]}>{st}★</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* 3. VERIFIED CUSTOMER FEEDBACK FEED */}
          <Animated.View
            ref={guide.registerTarget('feed')}
            onLayout={guide.registerLayoutY('feed')}
            style={guide.getSpotlightAnimStyle('feed')}
          >
            <Text style={s.sectionHeading}>
              CUSTOMER FEEDBACK ({filteredReviews.length})
            </Text>

            {loading && reviews.length === 0 ? (
              <View style={s.loadingBox}>
                <ActivityIndicator size="small" color={L.goldAmber} />
                <Text style={s.loadingText}>Loading verified customer reviews...</Text>
              </View>
            ) : filteredReviews.length === 0 ? (
              <View style={s.emptyCard3D}>
                <View style={s.emptyIconHalo}>
                  <Ionicons name="chatbubbles-outline" size={28} color={L.goldDk} />
                </View>
                <Text style={s.emptyTitle}>No Reviews in This Filter Yet</Text>
                <Text style={s.emptyDesc}>
                  Be the first to share your experience in this category!
                </Text>
                <TouchableOpacity
                  onPress={() => setModalVisible(true)}
                  activeOpacity={0.85}
                  style={s.emptyCta3D}
                >
                  <Ionicons name="create-outline" size={15} color={L.navy} />
                  <Text style={s.emptyCtaTxt}>Write First Review</Text>
                </TouchableOpacity>
              </View>
            ) : (
              filteredReviews.map((item) => {
                const isConfirmDelete = pendingDeleteId === item.id;
                return (
                  <View key={item.id} style={s.reviewCard3D}>
                    <View style={s.reviewTopRow}>
                      {item.avatar_url ? (
                        <Image source={{ uri: item.avatar_url }} style={s.avatarImg} />
                      ) : (
                        <View style={s.avatarFallback}>
                          <Text style={s.avatarTxt}>
                            {item.user_name ? item.user_name.charAt(0).toUpperCase() : 'U'}
                          </Text>
                        </View>
                      )}

                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <Text style={s.reviewerName} numberOfLines={1}>
                            {item.user_name}
                          </Text>
                          {item.verified && (
                            <View style={s.verifiedPill}>
                              <Ionicons name="checkmark-circle" size={11} color={L.emerald} />
                              <Text style={s.verifiedPillTxt}>Verified</Text>
                            </View>
                          )}
                        </View>

                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 }}>
                          <View style={{ flexDirection: 'row', gap: 1.5 }}>
                            {[1, 2, 3, 4, 5].map((st) => (
                              <Ionicons
                                key={st}
                                name={st <= item.rating ? 'star' : 'star-outline'}
                                size={12}
                                color="#F59E0B"
                              />
                            ))}
                          </View>
                          <Text style={s.categoryTag}>• {item.category}</Text>
                        </View>
                      </View>

                      <View style={{ alignItems: 'flex-end', gap: 4 }}>
                        <Text style={s.dateTxt}>
                          {new Date(item.created_at).toLocaleDateString()}
                        </Text>
                        {isAdmin && (
                          <TouchableOpacity
                            onPress={() => handleDeleteReview(item.id)}
                            style={[
                              s.adminDelBtn,
                              isConfirmDelete && { backgroundColor: L.coral },
                            ]}
                          >
                            <Text
                              style={[
                                s.adminDelTxt,
                                isConfirmDelete && { color: '#FFFFFF' },
                              ]}
                            >
                              {isConfirmDelete ? 'Confirm' : 'Delete'}
                            </Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    </View>

                    <Text style={s.commentTxt}>{item.comment}</Text>

                    <View style={s.reviewFooter}>
                      <TouchableOpacity
                        onPress={() => handleLike(item.id)}
                        activeOpacity={0.8}
                        style={[s.likeBtn3D, likedReviews[item.id] && s.likeBtnActive]}
                      >
                        <Ionicons
                          name={likedReviews[item.id] ? 'thumbs-up' : 'thumbs-up-outline'}
                          size={13}
                          color={likedReviews[item.id] ? L.goldDk : L.textSecondary}
                        />
                        <Text
                          style={[
                            s.likeBtnTxt,
                            likedReviews[item.id] && { color: L.goldDk, fontWeight: '900' },
                          ]}
                        >
                          Helpful ({item.likes_count || 0})
                        </Text>
                      </TouchableOpacity>

                      <Text style={s.hubWatermark}>Abu Mafhal Hub</Text>
                    </View>
                  </View>
                );
              })
            )}
          </Animated.View>
        </Animated.View>
      </ScrollView>

      {/* 3D WRITE REVIEW MODAL */}
      <Modal
        visible={modalVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={s.modalBackdrop}>
          <View style={s.modalCard3D}>
            <View style={s.modalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
                <View style={s.modalIconOrb}>
                  <Ionicons name="star" size={16} color="#FDE047" />
                </View>
                <View>
                  <Text style={s.modalTitle}>Write a Review</Text>
                  <Text style={s.modalSub}>Your review publishes live immediately</Text>
                </View>
              </View>
              <TouchableOpacity
                onPress={() => setModalVisible(false)}
                style={s.modalCloseBtn}
              >
                <Ionicons name="close" size={18} color={L.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 450 }}>
              <Text style={s.fieldLabel}>STAR RATING *</Text>
              <View style={s.starPickerRow}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <TouchableOpacity
                    key={star}
                    onPress={() => setNewRating(star)}
                    style={{ padding: 5 }}
                  >
                    <Ionicons
                      name={star <= newRating ? 'star' : 'star-outline'}
                      size={32}
                      color={star <= newRating ? '#F59E0B' : '#CBD5E1'}
                    />
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={s.fieldLabel}>SERVICE CATEGORY *</Text>
              <View style={s.modalCatsWrap}>
                {CATEGORIES.filter((c) => c !== 'All').map((cat) => {
                  const active = newCategory === cat;
                  return (
                    <TouchableOpacity
                      key={cat}
                      onPress={() => setNewCategory(cat)}
                      style={[s.modalCatChip, active && s.modalCatChipActive]}
                    >
                      <Text style={[s.modalCatTxt, active && s.modalCatTxtActive]}>{cat}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={s.fieldLabel}>YOUR NAME</Text>
              <TextInput
                style={s.modalInput}
                placeholder="Enter your name"
                placeholderTextColor="#94A3B8"
                value={userName}
                onChangeText={setUserName}
              />

              <Text style={s.fieldLabel}>YOUR FEEDBACK *</Text>
              <TextInput
                style={[s.modalInput, { height: 96, textAlignVertical: 'top', paddingTop: 10 }]}
                placeholder="Share what you loved about Abu Mafhal Hub..."
                placeholderTextColor="#94A3B8"
                multiline
                value={newComment}
                onChangeText={setNewComment}
              />

              <TouchableOpacity
                onPress={handlePostReview}
                disabled={submitting}
                activeOpacity={0.86}
                style={s.submitCta3D}
              >
                {submitting ? (
                  <ActivityIndicator color={L.navy} size="small" />
                ) : (
                  <>
                    <Ionicons name="send" size={15} color={L.navy} />
                    <Text style={s.submitCtaTxt}>Publish Review</Text>
                  </>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {toastMsg && (
        <View pointerEvents="none" style={s.toastWrap}>
          <View style={s.toastPill}>
            <Ionicons name="checkmark-circle" size={15} color="#4ADE80" />
            <Text style={s.toastText} numberOfLines={1}>
              {toastMsg}
            </Text>
          </View>
        </View>
      )}

      <NinSpotlightGuideOverlay {...guide.overlayProps} />
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: L.bg },
  scrollContent: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 124 },
  desktopScrollContent: { maxWidth: 680, alignSelf: 'center', width: '100%' },

  headerSubBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 2 },
  verifiedCountChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(74, 222, 128, 0.35)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  verifiedCountTxt: { color: '#86EFAC', fontSize: 10, fontWeight: '900' },
  headerAdminPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(253, 224, 71, 0.35)',
    paddingHorizontal: 9,
    paddingVertical: 5.5,
    borderRadius: 10,
  },
  headerAdminTxt: { color: '#FDE047', fontSize: 10, fontWeight: '800' },
  headerWritePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4.5,
    backgroundColor: '#FDE047',
    paddingHorizontal: 11,
    paddingVertical: 5.5,
    borderRadius: 10,
  },
  headerWriteTxt: { color: L.navy, fontSize: 10.5, fontWeight: '900' },

  passWrapper: { marginBottom: 15, minHeight: 214, position: 'relative' },
  passFace: {
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(212, 160, 23, 0.48)',
    borderBottomWidth: 5,
    borderBottomColor: '#B4830E',
    backgroundColor: L.navy,
    shadowColor: '#0A1628',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.24,
    shadowRadius: 18,
    elevation: 9,
    backfaceVisibility: 'hidden',
  },
  passBackFace: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  passGradient: { padding: 17, minHeight: 210, position: 'relative' },
  goldOrbTop: {
    position: 'absolute',
    top: -36,
    right: -28,
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
  },
  goldTopHairline: { position: 'absolute', top: 0, left: 24, right: 24, height: 2, backgroundColor: 'rgba(253, 224, 71, 0.55)' },
  passTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  trustBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(74, 222, 128, 0.35)',
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 10,
  },
  trustBadgeTxt: { color: '#86EFAC', fontSize: 9.5, fontWeight: '900', letterSpacing: 0.5 },
  flipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4.5,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(253, 230, 138, 0.35)',
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderRadius: 10,
  },
  flipBtnTxt: { color: '#FDE68A', fontSize: 10, fontWeight: '800' },

  scoreGrid: { flexDirection: 'row', alignItems: 'center', marginBottom: 13 },
  scoreLeft: { alignItems: 'center', paddingRight: 15 },
  scoreHuge: { color: '#FFFFFF', fontSize: 32, fontWeight: '900', lineHeight: 35 },
  scoreMeta: { color: '#CBD5E1', fontSize: 10, fontWeight: '700' },
  scoreDivider: { width: 1, height: 58, backgroundColor: 'rgba(255, 255, 255, 0.14)', marginRight: 14 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  barLbl: { color: '#FDE68A', fontSize: 10, fontWeight: '900', width: 26 },
  barTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: 'rgba(255, 255, 255, 0.14)', overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: '#F59E0B', borderRadius: 3 },
  barCount: { color: '#CBD5E1', fontSize: 10, fontWeight: '800', width: 24, textAlign: 'right' },

  passGoldCta: {
    height: 41,
    borderRadius: 13,
    backgroundColor: '#F59E0B',
    borderBottomWidth: 3,
    borderBottomColor: '#B45309',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  passGoldCtaTxt: { color: L.navy, fontSize: 12, fontWeight: '900' },
  backHeading: { color: '#FFFFFF', fontSize: 17, fontWeight: '900', marginBottom: 4 },
  backDesc: { color: '#CBD5E1', fontSize: 11.5, lineHeight: 16.5 },

  catStrip: { gap: 7, paddingVertical: 2 },
  catChip3D: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderBottomWidth: 3,
    borderColor: L.cardBorder,
    paddingHorizontal: 12,
    paddingVertical: 6.5,
    borderRadius: 12,
  },
  catChipActive: { backgroundColor: L.navy, borderColor: L.navy, borderBottomColor: L.goldAmber },
  catChipTxt: { color: L.textSecondary, fontSize: 11, fontWeight: '800' },
  catChipTxtActive: { color: '#FDE047', fontWeight: '900' },

  starFilterRow: { flexDirection: 'row', gap: 7, marginBottom: 14 },
  starPill3D: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderBottomWidth: 2.5,
    borderColor: L.cardBorder,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
  },
  starPillActive: { backgroundColor: '#FDE047', borderColor: '#F59E0B', borderBottomColor: '#B45309' },
  starPillTxt: { color: L.textSecondary, fontSize: 11, fontWeight: '800' },
  starPillTxtActive: { color: L.navy, fontWeight: '900' },

  sectionHeading: { color: L.textPrimary, fontSize: 12, fontWeight: '900', letterSpacing: 0.7, marginBottom: 10, paddingHorizontal: 2 },
  loadingBox: { alignItems: 'center', justifyContent: 'center', paddingVertical: 40, gap: 8 },
  loadingText: { color: L.textMuted, fontSize: 12, fontWeight: '600' },

  emptyCard3D: {
    backgroundColor: L.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: L.cardBorder,
    borderBottomWidth: 4,
    borderBottomColor: '#CBD5E1',
    padding: 24,
    alignItems: 'center',
  },
  emptyIconHalo: {
    width: 58,
    height: 58,
    borderRadius: 20,
    backgroundColor: L.goldLight,
    borderWidth: 1.5,
    borderColor: '#F59E0B',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 11,
  },
  emptyTitle: { color: L.textPrimary, fontSize: 15, fontWeight: '900', marginBottom: 5 },
  emptyDesc: { color: L.textSecondary, fontSize: 12, textAlign: 'center', lineHeight: 17, marginBottom: 16 },
  emptyCta3D: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#F59E0B',
    borderBottomWidth: 3,
    borderBottomColor: '#B45309',
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 14,
  },
  emptyCtaTxt: { color: L.navy, fontSize: 12.5, fontWeight: '900' },

  reviewCard3D: {
    backgroundColor: L.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: L.cardBorder,
    borderBottomWidth: 4,
    borderBottomColor: '#CBD5E1',
    padding: 14,
    marginBottom: 11,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  reviewTopRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  avatarImg: { width: 40, height: 40, borderRadius: 14, backgroundColor: '#E2E8F0' },
  avatarFallback: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: L.navy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarTxt: { color: '#FDE047', fontSize: 15, fontWeight: '900' },
  reviewerName: { color: L.textPrimary, fontSize: 13.5, fontWeight: '900' },
  verifiedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: L.emeraldBg,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  verifiedPillTxt: { color: L.emeraldDk, fontSize: 9, fontWeight: '900' },
  categoryTag: { color: L.textMuted, fontSize: 10.5, fontWeight: '700' },
  dateTxt: { color: L.textMuted, fontSize: 10, fontWeight: '600' },
  adminDelBtn: { backgroundColor: L.coralBg, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6 },
  adminDelTxt: { color: L.coral, fontSize: 9.5, fontWeight: '900' },
  commentTxt: { color: L.textPrimary, fontSize: 13, lineHeight: 19, marginBottom: 11 },
  reviewFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 9,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  likeBtn3D: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: L.cardBorder,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  likeBtnActive: { backgroundColor: L.goldLight, borderColor: '#F59E0B' },
  likeBtnTxt: { color: L.textSecondary, fontSize: 11, fontWeight: '700' },
  hubWatermark: { color: L.textMuted, fontSize: 10, fontWeight: '700' },

  modalBackdrop: { flex: 1, backgroundColor: 'rgba(6, 14, 27, 0.72)', justifyContent: 'center', alignItems: 'center', padding: 16 },
  modalCard3D: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#FFFFFF',
    borderRadius: 26,
    borderWidth: 1,
    borderColor: L.cardBorder,
    borderBottomWidth: 5,
    borderBottomColor: '#CBD5E1',
    padding: 18,
  },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 13 },
  modalIconOrb: { width: 36, height: 36, borderRadius: 12, backgroundColor: L.navy, alignItems: 'center', justifyContent: 'center' },
  modalTitle: { color: L.textPrimary, fontSize: 15.5, fontWeight: '900' },
  modalSub: { color: L.textMuted, fontSize: 10.5, fontWeight: '600' },
  modalCloseBtn: { width: 32, height: 32, borderRadius: 11, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  fieldLabel: { color: L.textMuted, fontSize: 9.5, fontWeight: '900', letterSpacing: 0.7, marginBottom: 6 },
  starPickerRow: { flexDirection: 'row', justifyContent: 'center', gap: 4, marginBottom: 12 },
  modalCatsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  modalCatChip: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: L.cardBorder,
    paddingHorizontal: 10,
    paddingVertical: 6.5,
    borderRadius: 10,
  },
  modalCatChipActive: { backgroundColor: L.navy, borderColor: L.navy },
  modalCatTxt: { color: L.textSecondary, fontSize: 11, fontWeight: '800' },
  modalCatTxtActive: { color: '#FDE047', fontWeight: '900' },
  modalInput: {
    height: 44,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: L.cardBorder,
    borderRadius: 12,
    paddingHorizontal: 12,
    color: L.textPrimary,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 12,
  },
  submitCta3D: {
    height: 46,
    borderRadius: 14,
    backgroundColor: '#F59E0B',
    borderBottomWidth: 3.5,
    borderBottomColor: '#B45309',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    marginTop: 2,
  },
  submitCtaTxt: { color: L.navy, fontSize: 13, fontWeight: '900' },

  toastWrap: { position: 'absolute', left: 16, right: 16, bottom: 94, alignItems: 'center', zIndex: 80 },
  toastPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: L.navy,
    borderWidth: 1,
    borderColor: 'rgba(253, 224, 71, 0.45)',
    paddingHorizontal: 15,
    paddingVertical: 9.5,
    borderRadius: 15,
    elevation: 8,
  },
  toastText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
});
