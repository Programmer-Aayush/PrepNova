import { Image, type ImageSource } from 'expo-image';
import { useEffect, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';

interface FrontHeroBackdropProps {
  isDark: boolean;
}

export interface SubjectCubeAsset {
  code: string;
  accent: string;
  secondaryAccent: string;
  image: ImageSource | number;
}

export const SUBJECT_CUBES: SubjectCubeAsset[] = [
  {
    code: 'AM1',
    accent: '#EC4899',
    secondaryAccent: '#8B5CF6',
    image: require('../../assets/images/subjects/cube-am1.jpg'),
  },
  {
    code: 'AP1',
    accent: '#38BDF8',
    secondaryAccent: '#A855F7',
    image: require('../../assets/images/subjects/cube-ap1.jpg'),
  },
  {
    code: 'AC1',
    accent: '#10B981',
    secondaryAccent: '#22D3EE',
    image: require('../../assets/images/subjects/cube-ac1.jpg'),
  },
  {
    code: 'EM',
    accent: '#F97316',
    secondaryAccent: '#F59E0B',
    image: require('../../assets/images/subjects/cube-em.jpg'),
  },
  {
    code: 'BEE',
    accent: '#22D3EE',
    secondaryAccent: '#6366F1',
    image: require('../../assets/images/subjects/cube-bee.jpg'),
  },
  {
    code: 'PCE',
    accent: '#A855F7',
    secondaryAccent: '#EC4899',
    image: require('../../assets/images/subjects/cube-pce.jpg'),
  },
];

export const SUBJECT_CUBE_BY_CODE: Record<string, SubjectCubeAsset> =
  Object.fromEntries(SUBJECT_CUBES.map((item) => [item.code, item]));

const CUBE_SIZE = 74;
const CUBE_GAP = 14;
const TRACK_STEP = CUBE_SIZE + CUBE_GAP; // 88px per slot
const SINGLE_TRACK_WIDTH = SUBJECT_CUBES.length * TRACK_STEP; // 528px seamless loop

interface AnimatedSubjectCubeProps {
  item: SubjectCubeAsset;
  row: number;
  col: number;
  isDark: boolean;
}

function AnimatedSubjectCube({
  item,
  row,
  col,
  isDark,
}: AnimatedSubjectCubeProps) {
  const [bounce] = useState(() => new Animated.Value(0));
  const [spin360] = useState(() => new Animated.Value(0));
  const [tapSpring] = useState(() => new Animated.Value(0));

  const staggerMs = (row * 310 + col * 220) % 1600;
  const spinDuration = 7200 + ((row + col) % 3) * 1400;

  useEffect(() => {
    let cancelled = false;
    let bounceLoop: Animated.CompositeAnimation | null = null;
    let spinLoop: Animated.CompositeAnimation | null = null;

    const timer = setTimeout(() => {
      if (cancelled) return;

      bounceLoop = Animated.loop(
        Animated.sequence([
          Animated.timing(bounce, {
            toValue: 1,
            duration: 1450 + ((row + col) % 3) * 180,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(bounce, {
            toValue: 0,
            duration: 1450 + ((row + col) % 3) * 180,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ])
      );
      bounceLoop.start();

      spinLoop = Animated.loop(
        Animated.timing(spin360, {
          toValue: 1,
          duration: spinDuration,
          easing: Easing.linear,
          useNativeDriver: true,
        })
      );
      spinLoop.start();
    }, staggerMs);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      bounceLoop?.stop();
      spinLoop?.stop();
    };
  }, [bounce, spin360, row, col, staggerMs, spinDuration]);

  const handlePress = () => {
    Animated.sequence([
      Animated.spring(tapSpring, {
        toValue: 1,
        friction: 4,
        tension: 190,
        useNativeDriver: true,
      }),
      Animated.spring(tapSpring, {
        toValue: 0,
        friction: 5,
        tension: 130,
        useNativeDriver: true,
      }),
    ]).start();
  };

  const waveLiftY = bounce.interpolate({
    inputRange: [0, 1],
    outputRange: [8, -14],
  });

  const tapLiftY = tapSpring.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -20],
  });

  const translateY = Animated.add(waveLiftY, tapLiftY);

  const scale = bounce.interpolate({
    inputRange: [0, 1],
    outputRange: [0.95, 1.07],
  });

  const rotateZ = spin360.interpolate({
    inputRange: [0, 1],
    outputRange: row % 2 === 1 ? ['360deg', '0deg'] : ['0deg', '360deg'],
  });

  const tiltY = bounce.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: ['-8deg', '8deg', '-8deg'],
  });

  const wallBg = isDark ? '#0B0F17' : '#D1D5DB';

  return (
    <Pressable onPress={handlePress} style={styles.cubeSlot}>
      {/* 3D Bouncing + 360 Rotating Cube Assembly */}
      <Animated.View
        style={[
          styles.cubeBodyWrap,
          {
            transform: [
              { perspective: 620 },
              { translateY },
              { scale },
              { rotateY: tiltY },
              { rotateZ },
            ],
          },
        ]}
      >
        {/* 3D Extruded Bottom/Side Thickness Wall */}
        <View
          style={[
            styles.cubeDepthWall,
            {
              backgroundColor: wallBg,
              borderColor: item.secondaryAccent,
            },
          ]}
        />

        {/* Top Cube Face Displaying ONLY Pure 3D Artwork (No Text Overlay) */}
        <View
          style={[
            styles.cubeTopFace,
            {
              borderTopColor: 'rgba(255, 255, 255, 0.28)',
              borderLeftColor: 'rgba(255, 255, 255, 0.22)',
              borderRightColor: item.accent,
              borderBottomColor: item.accent,
            },
          ]}
        >
          <Image
            source={item.image}
            contentFit="cover"
            style={styles.cubeArtworkImage}
          />
        </View>
      </Animated.View>
    </Pressable>
  );
}

interface MarqueeRowProps {
  rowIndex: number;
  offsetShift: number;
  durationMs: number;
  isDark: boolean;
}

function ContinuousLeftToRightRow({
  rowIndex,
  offsetShift,
  durationMs,
  isDark,
}: MarqueeRowProps) {
  const [marqueeX] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(marqueeX, {
        toValue: 1,
        duration: durationMs,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [marqueeX, durationMs]);

  // Continuous seamless left-to-right translation (-SINGLE_TRACK_WIDTH -> 0)
  const translateX = marqueeX.interpolate({
    inputRange: [0, 1],
    outputRange: [-SINGLE_TRACK_WIDTH, 0],
  });

  const rotatedOrder = [
    ...SUBJECT_CUBES.slice(offsetShift),
    ...SUBJECT_CUBES.slice(0, offsetShift),
  ];
  const doubledTrack = [...rotatedOrder, ...rotatedOrder];

  return (
    <Animated.View
      style={[
        styles.marqueeTrack,
        { transform: [{ translateX }] },
      ]}
    >
      {doubledTrack.map((item, idx) => (
        <AnimatedSubjectCube
          key={`${rowIndex}_${item.code}_${idx}`}
          item={item}
          row={rowIndex}
          col={idx}
          isDark={isDark}
        />
      ))}
    </Animated.View>
  );
}

/**
 * Interactive 3D-perspective cube showcase featuring custom 3D artwork per engineering
 * subject, moving continuously left-to-right, bouncing up and down, and spinning 360°.
 */
export function FrontHeroBackdrop({ isDark }: FrontHeroBackdropProps) {
  return (
    <View style={styles.container}>
      {/* Tilted 3D Stage with Continuous Left-to-Right Conveyor Rows */}
      <View
        style={[
          styles.stage3D,
          {
            transform: [
              { perspective: 820 },
              { rotateX: '24deg' },
            ],
          },
        ]}
      >
        <ContinuousLeftToRightRow
          rowIndex={0}
          offsetShift={0}
          durationMs={14000}
          isDark={isDark}
        />
        <ContinuousLeftToRightRow
          rowIndex={1}
          offsetShift={3}
          durationMs={17500}
          isDark={isDark}
        />
        <ContinuousLeftToRightRow
          rowIndex={2}
          offsetShift={1}
          durationMs={15500}
          isDark={isDark}
        />
      </View>

      {/* Bottom Vignette Transition */}
      <View
        pointerEvents="none"
        style={[
          styles.bottomFadeTop,
          {
            backgroundColor: isDark
              ? 'rgba(7, 7, 11, 0.35)'
              : 'rgba(255, 248, 240, 0.3)',
          },
        ]}
      />
      <View
        pointerEvents="none"
        style={[
          styles.bottomFadeDeep,
          {
            backgroundColor: isDark
              ? 'rgba(7, 7, 11, 0.85)'
              : 'rgba(255, 248, 240, 0.84)',
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 348,
    overflow: 'hidden',
  },
  stage3D: {
    position: 'absolute',
    top: 12,
    left: 0,
    right: 0,
    gap: 14,
  },
  marqueeTrack: {
    flexDirection: 'row',
    width: SINGLE_TRACK_WIDTH * 2,
    alignItems: 'center',
  },
  cubeSlot: {
    width: CUBE_SIZE,
    height: CUBE_SIZE,
    marginRight: CUBE_GAP,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cubeBodyWrap: {
    width: CUBE_SIZE - 2,
    height: CUBE_SIZE - 2,
    position: 'relative',
  },
  cubeDepthWall: {
    position: 'absolute',
    top: 6,
    left: 5,
    width: CUBE_SIZE - 8,
    height: CUBE_SIZE - 8,
    borderRadius: 18,
    borderWidth: 1,
  },
  cubeTopFace: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: CUBE_SIZE - 8,
    height: CUBE_SIZE - 8,
    borderRadius: 18,
    borderWidth: 1.5,
    overflow: 'hidden',
    backgroundColor: '#1B232E',
  },
  cubeArtworkImage: {
    width: '100%',
    height: '100%',
    transform: [{ scale: 1.26 }, { translateY: -3 }],
  },
  bottomFadeTop: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 58,
    height: 75,
  },
  bottomFadeDeep: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 70,
  },
});
