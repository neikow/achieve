import {
  Target,
  BookOpen,
  Dumbbell,
  Heart,
  Brain,
  Briefcase,
  GraduationCap,
  Code,
  Music,
  Palette,
  Plane,
  Home,
  DollarSign,
  Users,
  Trophy,
  Flame,
  Leaf,
  Coffee,
  Camera,
  Globe,
  Rocket,
  Star,
  Wrench,
  PiggyBank,
  type LucideIcon,
} from "lucide-react";

export const NODE_ICONS: { key: string; icon: LucideIcon }[] = [
  { key: "target", icon: Target },
  { key: "book-open", icon: BookOpen },
  { key: "dumbbell", icon: Dumbbell },
  { key: "heart", icon: Heart },
  { key: "brain", icon: Brain },
  { key: "briefcase", icon: Briefcase },
  { key: "graduation-cap", icon: GraduationCap },
  { key: "code", icon: Code },
  { key: "music", icon: Music },
  { key: "palette", icon: Palette },
  { key: "plane", icon: Plane },
  { key: "home", icon: Home },
  { key: "dollar-sign", icon: DollarSign },
  { key: "users", icon: Users },
  { key: "trophy", icon: Trophy },
  { key: "flame", icon: Flame },
  { key: "leaf", icon: Leaf },
  { key: "coffee", icon: Coffee },
  { key: "camera", icon: Camera },
  { key: "globe", icon: Globe },
  { key: "rocket", icon: Rocket },
  { key: "star", icon: Star },
  { key: "wrench", icon: Wrench },
  { key: "piggy-bank", icon: PiggyBank },
];

export const NODE_ICON_KEYS = NODE_ICONS.map((entry) => entry.key);

const NODE_ICON_MAP = new Map(NODE_ICONS.map((entry) => [entry.key, entry.icon]));

export function getNodeIcon(key: string): LucideIcon | undefined {
  return NODE_ICON_MAP.get(key);
}
