import {
  BarChart3,
  BookOpen,
  Calendar,
  ClipboardCheck,
  ClipboardList,
  FileText,
  GraduationCap,
  HelpCircle,
  Kanban,
  Layers,
  LayoutDashboard,
  ListChecks,
  Mail,
  MessageSquareText,
  Palette,
  PlayCircle,
  Puzzle,
  Send,
  Settings,
  Type,
  UserCog,
  Users,
} from "lucide-react";

export type AdminNavIconKey =
  | "overview"
  | "content"
  | "courses"
  | "exercises"
  | "schedule"
  | "commercial"
  | "integrations"
  | "settings"
  | "pages"
  | "texts"
  | "appearance"
  | "clients"
  | "adminUsers"
  | "messages"
  | "reports"
  | "materials"
  | "lessons"
  | "questions"
  | "lists"
  | "quiz"
  | "modules"
  | "formations"
  | "newsletter"
  | "leads"
  | "media"
  | "freeArea"
  | "products"
  | "orders"
  | "taxonomy"
  | "comments"
  | "corrections"
  | "day101"
  | "liveClasses";

/**
 * Ícone Lucide serial do item de navegação do Estúdio (`AdminStudioFrame`), sempre decorativo
 * (`aria-hidden="true"`, traço 1.75) — o nome acessível vem do rótulo do link.
 *
 * @param props `iconKey` do item e `className` opcional (padrão `h-5 w-5 shrink-0`).
 * @returns O ícone correspondente à chave.
 * @throws Nunca lança (o tipo fechado garante que toda chave tem um ramo).
 * @example
 * <AdminNavIcon iconKey="overview" />; // <LayoutDashboard aria-hidden="true" … />
 */
export function AdminNavIcon({
  iconKey,
  className = "h-5 w-5 shrink-0",
}: {
  readonly iconKey: AdminNavIconKey;
  readonly className?: string;
}) {
  switch (iconKey) {
    case "overview":
      return <LayoutDashboard className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "content":
      return <FileText className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "courses":
      return <GraduationCap className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "exercises":
      return <ClipboardList className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "schedule":
      return <Calendar className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "commercial":
      return <Users className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "integrations":
      return <Puzzle className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "settings":
      return <Settings className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "pages":
      return <FileText className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "texts":
      return <Type className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "appearance":
      return <Palette className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "clients":
      return <Users className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "adminUsers":
      return <UserCog className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "messages":
      return <Mail className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "reports":
      return <BarChart3 className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "materials":
      return <BookOpen className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "lessons":
      return <PlayCircle className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "questions":
      return <HelpCircle className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "lists":
      return <ListChecks className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "quiz":
      return <ClipboardCheck className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "modules":
      return <Layers className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "formations":
      return <GraduationCap className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "newsletter":
      return <Send className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "leads":
      return <Kanban className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "media":
      return <FileText className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "freeArea":
      return <BookOpen className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "products":
      return <ClipboardList className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "orders":
      return <FileText className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "taxonomy":
      return <Layers className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "comments":
      return <MessageSquareText className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "corrections":
      return <ClipboardList className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "day101":
      return <Calendar className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "liveClasses":
      return <PlayCircle className={className} strokeWidth={1.75} aria-hidden="true" />;
  }
}
