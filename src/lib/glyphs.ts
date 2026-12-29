import type { Component } from 'svelte';
import {
	Ban,
	Banknote,
	BedDouble,
	Bell,
	Biohazard,
	Building,
	CalendarDays,
	Check,
	CircleCheck,
	CircleDot,
	CircleQuestionMark,
	CircleX,
	Clock3,
	CreditCard,
	Dna,
	Droplet,
	Eye,
	FileText,
	FlaskConical,
	FolderOpen,
	Hand,
	Hospital,
	Hotel,
	Hourglass,
	House,
	Inbox,
	Lightbulb,
	LockKeyhole,
	Mail,
	MessageCircle,
	Microscope,
	NotebookPen,
	OctagonX,
	PartyPopper,
	Phone,
	Pill,
	Play,
	Receipt,
	Repeat,
	ScanLine,
	ScrollText,
	Search,
	Settings,
	ShieldCheck,
	Smartphone,
	Stethoscope,
	Tag,
	TestTubeDiagonal,
	TriangleExclamationPoint,
	User,
	UserRound,
	Users,
	UsersRound,
	Wallet
} from '@lucide/svelte';

/**
 * GBridge's icon tiles. Screens describe an idea with an emoji (see emoji.ts), and the
 * Glyph component draws the matching vector icon on a lit, shaded tile in a brand colour,
 * so every device shows the same artwork (emoji fonts differ between Windows, Android and iOS).
 * The SVG is inline: no image files, no extra requests. Unknown emoji fall back to the emoji itself.
 */
export type GlyphTone = 'brand' | 'emerald' | 'green' | 'teal' | 'sky' | 'cyan' | 'blue' | 'violet' | 'amber' | 'orange' | 'rose' | 'red' | 'slate';

/** Top and bottom of each tile's gradient. */
export const TONE_GRADIENT: Record<GlyphTone, [string, string]> = {
	brand: ['#34d399', '#0e8fcf'],
	emerald: ['#34d399', '#059669'],
	green: ['#4ade80', '#16a34a'],
	teal: ['#2dd4bf', '#0d9488'],
	sky: ['#38bdf8', '#0284c7'],
	cyan: ['#22d3ee', '#0891b2'],
	blue: ['#60a5fa', '#2563eb'],
	violet: ['#818cf8', '#4f46e5'],
	amber: ['#fbbf24', '#d97706'],
	orange: ['#fb923c', '#ea580c'],
	rose: ['#fb7185', '#e11d48'],
	red: ['#f87171', '#dc2626'],
	slate: ['#94a3b8', '#475569']
};

type Glyph = { icon: Component<Record<string, unknown>>; tone: GlyphTone };
const g = (icon: unknown, tone: GlyphTone): Glyph => ({ icon: icon as Glyph['icon'], tone });

/** Keyed by emoji without the variation selector (U+FE0F), which some sources include and some do not. */
const GLYPHS: Record<string, Glyph> = {
	'📅': g(CalendarDays, 'sky'),
	'✅': g(CircleCheck, 'emerald'),
	'✓': g(Check, 'emerald'),
	'🏷': g(Tag, 'rose'),
	'📄': g(FileText, 'teal'),
	'⏳': g(Hourglass, 'amber'),
	'🎉': g(PartyPopper, 'orange'),
	'💰': g(Wallet, 'emerald'),
	'🕒': g(Clock3, 'violet'),
	'🧪': g(TestTubeDiagonal, 'brand'),
	'⚙': g(Settings, 'slate'),
	'🔬': g(Microscope, 'blue'),
	'⚠': g(TriangleExclamationPoint, 'amber'),
	'🛡': g(ShieldCheck, 'blue'),
	'💳': g(CreditCard, 'violet'),
	'⛔': g(OctagonX, 'red'),
	'🩸': g(Droplet, 'red'),
	'🩻': g(ScanLine, 'cyan'),
	'👩‍⚕': g(Stethoscope, 'teal'),
	'🚫': g(Ban, 'red'),
	'✖': g(CircleX, 'red'),
	'✕': g(CircleX, 'red'),
	'💊': g(Pill, 'rose'),
	'🛏': g(BedDouble, 'violet'),
	'🩺': g(Stethoscope, 'teal'),
	'🏥': g(Hospital, 'brand'),
	'🏨': g(Hotel, 'blue'),
	'✉': g(Mail, 'sky'),
	'🔔': g(Bell, 'amber'),
	'👥': g(Users, 'violet'),
	'🧑‍🤝‍🧑': g(UsersRound, 'teal'),
	'🧫': g(FlaskConical, 'green'),
	'⚗': g(FlaskConical, 'sky'),
	'🧾': g(Receipt, 'orange'),
	'📜': g(ScrollText, 'slate'),
	'🏠': g(House, 'brand'),
	'🧬': g(Dna, 'violet'),
	'🏢': g(Building, 'slate'),
	'📝': g(NotebookPen, 'sky'),
	'🔁': g(Repeat, 'cyan'),
	'🔐': g(LockKeyhole, 'blue'),
	'🙂': g(UserRound, 'emerald'),
	'🧑': g(User, 'teal'),
	'📞': g(Phone, 'green'),
	'🗂': g(FolderOpen, 'amber'),
	'❓': g(CircleQuestionMark, 'sky'),
	'💡': g(Lightbulb, 'amber'),
	'📲': g(Smartphone, 'blue'),
	'📭': g(Inbox, 'slate'),
	'💬': g(MessageCircle, 'sky'),
	'🦠': g(Biohazard, 'green'),
	'🔍': g(Search, 'slate'),
	'👀': g(Eye, 'sky'),
	'👋': g(Hand, 'amber'),
	'💵': g(Banknote, 'emerald'),
	'▶': g(Play, 'brand'),
	'▫': g(CircleDot, 'slate')
};

export function glyphFor(emoji: string | undefined): Glyph | undefined {
	return emoji ? GLYPHS[emoji.replace(/\uFE0F/g, '')] : undefined;
}

const LEADING_EMOJI = /^(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*\uFE0F?)\s*/u;

/** Splits a leading emoji off text written by the server (e.g. notification titles), so it can be drawn as an icon. */
export function splitEmoji(text: string): { emoji?: string; text: string } {
	const m = text.match(LEADING_EMOJI);
	return m && glyphFor(m[1]) ? { emoji: m[1], text: text.slice(m[0].length) } : { text };
}
