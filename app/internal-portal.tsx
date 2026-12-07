"use client";

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type AnchorHTMLAttributes,
  type CSSProperties,
  type ReactNode,
} from "react";
import siteContent from "../content/site.json";
import HeaderHelp from "./header-help";
import HeaderMenu from "./header-menu";
import HeaderAccessibility from "./header-accessibility";
import SharedPortalFooter from "./portal-footer";
import ContactIcon from "./contact-icon";
import { whatsappHref } from "./contact-links";
import { searchServices } from "./search-engine";
import SearchSuggestions from "./search-suggestions";
import {
  PENDING_SERVICE_INFORMATION,
  services as builtInServices,
  type Service,
} from "./service-catalog";
import { useCatalogServices } from "./catalog-provider";
import {
  loadServicePopularity,
  recordServiceSearch,
} from "./search-popularity-client";
import { trackServiceClick, trackServiceStart } from "./analytics";
import { contactForService, organizationForService } from "./service-contacts";
import { extractEmailAddresses, sameInPersonServiceOffice, serviceWhereWhen } from "./service-where-when";
import { serviceRequestNoticeText } from "./service-request-system";
import { serviceFieldLabel, serviceEditGroups, sameAttendanceUnit } from "./service-edit-fields";
import { seiLinkChoice, serviceEditValues } from "./direct-service-content";
import { servicePageCopy } from "./service-page-copy";
import { isPendingServiceValue, serviceDisplayValue, serviceSectionLabels } from "./service-presentation";
import { serviceValue } from "./service-value";
import { ServiceMoreInformation } from "./service-more-information";
import { workbookFieldProps, workbookStepParts } from "./workbook-service";
import { ServiceDocumentItems } from "./service-documents";
import { ServiceSecondStage, hasServiceSecondStage, secondStageTitle } from "./service-second-stage";
import { WorkbookWhereWhenIntro, WorkbookWhereWhenHours, workbookHasHours, workbookWhereWhenPresentationProps } from "./workbook-where-when";
import { CollectionScheduleSection } from "./coleta-cronograma";
import ShareServiceButton from "./share-service-button";
import { defaultTutorialFile, tutorialVideoFields, tutorialVideoForService, tutorialVideoSrc, vacationTutorials } from "./service-tutorial";

// O roteador cliente do Vinext pode cancelar a navegação ao preparar o RSC.
// Links internos simples preservam a URL e funcionam também sem JavaScript.
function Link({
  href,
  children,
  onClick,
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
  children?: ReactNode;
}) {
  const services = useCatalogServices();
  return (
    <a href={href} {...props} onClick={(event) => {
      const service = services.find((entry) => serviceHref(entry) === href);
      if (service) {
        trackServiceClick(service);
        if (/^https?:\/\//i.test(href)) trackServiceStart(service);
      }
      onClick?.(event);
    }}>
      {children}
    </a>
  );
}

type Audience = { id: string; label: string; description?: string };
type Category = { id: string; label: string; description?: string };
type InternalItem = {
  id: string;
  type: string;
  role?: string;
  value?: string;
  text?: string;
  url?: string;
  src?: string;
  alt?: string;
  placeholder?: string;
  buttonText?: string;
};
type InternalSegment = {
  id: string;
  type: string;
  enabled: boolean;
  style: {
    background?: string;
    color?: string;
    accent?: string;
    width?: string;
    spacing?: string;
    radius?: string;
    variant?: string;
    headingFont?: string;
    bodyFont?: string;
    fontSize?: string;
    hoverEffect?: string;
    clickEffect?: string;
    backgroundImage?: string;
  };
  items: InternalItem[];
};
type Mode = "audience" | "category" | "all";
type DirectorySort = "relevance" | "nameAsc" | "nameDesc" | "newest" | "oldest";
type CarouselLayout = { rows: number; visibleColumns: number; gap: number };

const page = siteContent.pages[0];
const segment = (type: string) =>
  page.segments.find((entry) => entry.type === type);
const audiences = (segment("audiences")?.items.filter(
  (item) => item.type === "audience",
) || []) as unknown as Audience[];
const categories = (segment("categories")?.items.filter(
  (item) => item.type === "category",
) || []) as unknown as Category[];
const legacyTaxCategory: Category = {
  id: "cat-tributos",
  label: "Tributos",
  description: "Impostos e taxas municipais.",
};
const matchesCategory = (service: Service, category: string) =>
  category === "todos" ||
  service.category === category ||
  (category === "Tributos" &&
    (service.category === "Impostos" || service.category === "Taxas e Impostos"));
const searchCategories = categories.map((entry) => ({
  id: entry.id,
  label: entry.label,
}));
const officialCategoryLabels = new Set(categories.map((entry) => entry.label));
const directoryPage = siteContent.pages.find(
  (entry) => entry.id === "directory",
);
const detailPage = siteContent.pages.find(
  (entry) => entry.id === "service-detail",
);
const design = siteContent.site.design;
const fontStacks: Record<string, string> = {
  lora: '"Lora Variable",Georgia,serif',
  source: '"Source Sans 3 Variable","Segoe UI",sans-serif',
  segoe: '"Segoe UI",Tahoma,sans-serif',
  georgia: 'Georgia,"Times New Roman",serif',
  cambria: "Cambria,Georgia,serif",
  arial: "Arial,Helvetica,sans-serif",
};
const slugify = (value = "") =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
const external = (url = "") =>
  /^https?:\/\//i.test(url)
    ? { target: "_blank", rel: "noreferrer" }
    : {};
const serviceAudiences = (service: Service) =>
  service.audienceIds?.length
    ? service.audienceIds
    : service.audienceId
      ? [service.audienceId]
      : [];
const serviceAudienceLabel = (service: Service) =>
  service.audienceLabel || serviceAudiences(service)
    .map((id) => audiences.find((entry) => entry.id === id)?.label || id)
    .join(" · ");
const falabrManifestationUrl =
  "https://falabr.cgu.gov.br/web/home";
const serviceHref = (service: Service) =>
  service.slug ? `/servicos/${service.slug}` : service.url;
const serviceLinkProps = (service: Service) =>
  service.slug ? {} : { target: "_blank", rel: "noreferrer" };
const internalSegment = (pageEntry: typeof directoryPage, type: string) =>
  pageEntry?.segments.find((entry) => entry.type === type) as unknown as
    | InternalSegment
    | undefined;
const internalText = (
  entry: InternalSegment | undefined,
  role: string,
  fallback: string,
) => entry?.items.find((item) => item.role === role)?.value || fallback;
const internalSearch = (entry: InternalSegment | undefined) =>
  entry?.items.find((item) => item.type === "search");
function internalStyle(entry?: InternalSegment) {
  return entry
    ? ({
        "--segment-bg": entry.style.background || siteContent.site.surfaceColor,
        "--segment-color": entry.style.color || siteContent.site.textColor,
        "--segment-accent": entry.style.accent || siteContent.site.primaryColor,
        "--segment-heading-font":
          fontStacks[entry.style.headingFont || design.headingFont || "lora"],
        "--segment-body-font":
          fontStacks[entry.style.bodyFont || design.bodyFont || "source"],
        backgroundImage: entry.style.backgroundImage
          ? `linear-gradient(rgba(3,45,35,.72),rgba(3,45,35,.72)),url(${JSON.stringify(entry.style.backgroundImage)})`
          : undefined,
      } as CSSProperties)
    : undefined;
}
function internalClasses(entry: InternalSegment | undefined, base: string) {
  if (!entry) return base;
  return `${base} internal-editable segment-${entry.type} variant-${entry.style.variant || design.theme || "institutional"} width-${entry.style.width || "contained"} spacing-${entry.style.spacing || "comfortable"} radius-${entry.style.radius || "square"} text-size-${entry.style.fontSize || design.fontSize || "normal"} segment-hover-${entry.style.hoverEffect || design.hoverEffect || "none"} segment-click-${entry.style.clickEffect || design.clickEffect || "none"}`;
}

function rootProps(extraClass = "") {
  return {
    className: `site-root internal-site site-theme-${design.theme || "institutional"} site-palette-${design.palette || "amargosa"}${extraClass ? ` ${extraClass}` : ""}`,
    style: {
      "--green": siteContent.site.primaryColor,
      "--red": siteContent.site.accentColor,
      "--deep": siteContent.site.deepColor,
      "--cream": siteContent.site.surfaceColor,
      "--ink": siteContent.site.textColor,
      "--muted": siteContent.site.mutedColor,
      "--site-heading-font": fontStacks[design.headingFont || "lora"],
      "--site-body-font": fontStacks[design.bodyFont || "source"],
    } as CSSProperties,
  };
}

export function PortalHeader({
  pageEntry = detailPage,
}: { pageEntry?: typeof directoryPage } = {}) {
  const entry = internalSegment(pageEntry, "internalHeader");
  const links = (entry?.items.filter((item) => item.type === "link") ||
    []) as (InternalItem & { text?: string; url?: string })[];
  return (
    <header
      className={internalClasses(entry, "internal-header")}
      style={internalStyle(entry)}
    >
      <Link className="internal-brand municipal-brand" href="/">
        <picture>
          <source
            media="(max-width: 760px)"
            srcSet="/prefeitura-amargosa-simbolo.png"
          />
          <img
            src="/prefeitura-amargosa-logo-preta.png"
            alt="Prefeitura de Amargosa"
          />
        </picture>
      </Link>
      <nav aria-label="Navegação interna">
        {links
          .filter((item) => item.role !== "menu" && item.role !== "accessibility")
          .map((item) => (
            <Link
              key={item.id}
              href={item.url || "/"}
              {...external(item.url)}
            >
              {item.text}
            </Link>
          ))}
        <HeaderAccessibility />
        <HeaderHelp />
        <HeaderMenu />
      </nav>
    </header>
  );
}

function PortalFooter() {
  return <SharedPortalFooter />;
}

function ServiceManifestationNotice({ service }: { service: Service }) {
  if (serviceAudiences(service).includes("ouvidoria")) return null;

  return (
    <section id="manifestar-se" className="service-manifestation-notice">
      <h2>{serviceFieldLabel("ombudsman")}</h2>
      {service.directEdit?.fields.ombudsman !== undefined ? <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{/^https?:\/\/\S+$/i.test(service.directEdit.fields.ombudsman) ? <a href={service.directEdit.fields.ombudsman} target="_blank" rel="noreferrer">{service.directEdit.fields.ombudsman}</a> : serviceValue(service.directEdit.fields.ombudsman)}</p> : <p>
        Para orientações, dúvidas, reclamações, sugestões ou elogios, entre em
        contato com a{" "}
        <a href={falabrManifestationUrl} target="_blank" rel="noreferrer">
          nossa Ouvidoria
        </a>
        .
      </p>}
      <p>
        Para pedidos de informação com base na Lei nº 12.527/2011, utilize{" "}
        <Link href="/servicos/acesso-informacao">este serviço</Link>.
      </p>
    </section>
  );
}

export function LegacyServiceDirectory({
  mode,
  value,
}: {
  mode: Mode;
  value: string;
}) {
  const services = useCatalogServices();
  const introSegment = internalSegment(directoryPage, "internalHero");
  const searchSegment = internalSegment(directoryPage, "contextualSearch");
  const catalogSegment = internalSegment(directoryPage, "internalCatalog");
  const searchItem = internalSearch(searchSegment);
  const audience =
    mode === "audience"
      ? audiences.find((entry) => entry.id === value)
      : undefined;
  const category =
    mode === "category"
      ? categories.find(
          (entry) => slugify(entry.label) === value || entry.id === value,
        ) || (value === "tributos" ? legacyTaxCategory : undefined)
      : undefined;
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState(
    mode === "category" ? category?.label || "todos" : "todos",
  );
  const [audienceFilter, setAudienceFilter] = useState(
    mode === "audience" ? audience?.id || "todos" : "todos",
  );
  const [sortOrder, setSortOrder] = useState("alphabetical");
  const scoped = useMemo(
    () =>
      services
        .filter((service) => {
          const matchesAudience =
            audienceFilter === "todos" ||
            serviceAudiences(service).includes(audienceFilter);
          const matchesSelectedCategory = matchesCategory(service, categoryFilter);
          const normalized = query.trim().toLocaleLowerCase("pt-BR");
          return (
            matchesAudience &&
            matchesSelectedCategory &&
            (!normalized ||
              `${service.title} ${service.category} ${service.department}`
                .toLocaleLowerCase("pt-BR")
                .includes(normalized))
          );
        })
        .sort((a, b) =>
          sortOrder === "department"
            ? a.department.localeCompare(b.department, "pt-BR")
            : a.title.localeCompare(b.title, "pt-BR"),
        ),
    [audienceFilter, categoryFilter, query, sortOrder, services],
  );
  const availableCategories = categories.filter((entry) =>
    services.some(
      (service) =>
        matchesCategory(service, entry.label) &&
        (mode !== "audience" ||
          serviceAudiences(service).includes(audience?.id || "")),
    ),
  );
  const title = internalText(introSegment, "title", "Central de Serviços");
  const selectionTitle =
    audience?.label || category?.label || "Todos os serviços";
  const description =
    audience?.description ||
    category?.description ||
    internalText(
      introSegment,
      "description",
      "Consulte as informações oficiais dos serviços públicos de Amargosa e acesse o canal de solicitação quando necessário.",
    );
  return (
    <main {...rootProps()}>
      <a className="skip" href="#lista-servicos">
        Ir para os serviços
      </a>
      <PortalHeader pageEntry={directoryPage} />
      <section
        className={internalClasses(introSegment, "context-heading")}
        style={internalStyle(introSegment)}
      >
        <nav aria-label="Caminho de navegação">
          <Link href="/">Início</Link>
          <span>›</span>
          <strong>{selectionTitle}</strong>
        </nav>
        <h1>{title}</h1>
        <div className="context-tabs" aria-label="Formas de navegar">
          <Link
            className={mode === "category" ? "active" : ""}
            href="/#categorias"
          >
            Por categorias
          </Link>
          <Link
            className={mode === "audience" ? "active" : ""}
            href="/#publicos"
          >
            Por público
          </Link>
          <span>Por órgãos responsáveis</span>
          <span>Por iniciais (A–Z)</span>
        </div>
      </section>
      <section
        className={internalClasses(searchSegment, "context-search")}
        style={internalStyle(searchSegment)}
        aria-labelledby="context-search-title"
      >
        <header className="context-selection">
          <div>
            <small>
              {mode === "audience"
                ? "PÚBLICO SELECIONADO"
                : "CATEGORIA SELECIONADA"}
            </small>
            <strong id="context-search-title">{selectionTitle}</strong>
            <span>
              {scoped.length} serviço{scoped.length === 1 ? "" : "s"}
            </span>
          </div>
          <p>{description}</p>
        </header>
        <div className="context-filter-grid">
          <label className="context-query">
            <span>Buscar por serviço</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={searchItem?.placeholder || "Digite para buscar"}
            />
          </label>
          {mode === "audience" && (
            <label>
              {internalText(searchSegment, "categoryLabel", "Categoria")}
              <select
                value={categoryFilter}
                onChange={(event) => setCategoryFilter(event.target.value)}
              >
                <option value="todos">Todas as categorias</option>
                {availableCategories.map((entry) => (
                  <option key={entry.id} value={entry.label}>
                    {entry.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {mode === "category" && (
            <label>
              {internalText(searchSegment, "audienceLabel", "Público")}
              <select
                value={audienceFilter}
                onChange={(event) => setAudienceFilter(event.target.value)}
              >
                <option value="todos">Todos os públicos</option>
                {audiences.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Ordenar por
            <select
              value={sortOrder}
              onChange={(event) => setSortOrder(event.target.value)}
            >
              <option value="alphabetical">Ordem alfabética</option>
              <option value="department">Órgão responsável</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setCategoryFilter(
                mode === "category" ? category?.label || "todos" : "todos",
              );
              setAudienceFilter(
                mode === "audience" ? audience?.id || "todos" : "todos",
              );
            }}
          >
            {searchItem?.buttonText || "Limpar filtros"}
          </button>
        </div>
      </section>
      <section
        id="lista-servicos"
        className={internalClasses(catalogSegment, "context-results")}
        style={internalStyle(catalogSegment)}
      >
        <header>
          <p>
            Exibindo <strong>{scoped.length}</strong> resultado
            {scoped.length === 1 ? "" : "s"}
          </p>
          <b role="status" aria-live="polite">
            {selectionTitle}
          </b>
        </header>
        <div className="context-service-grid">
          {scoped.map((service) => (
            <Link
              className="context-service-card"
              key={service.id}
              href={serviceHref(service)}
              {...serviceLinkProps(service)}
            >
              <i aria-hidden="true">+</i>
              <span>
                <small className="service-public-tag">
                  {serviceAudienceLabel(service)}
                </small>
                <strong>{service.title}</strong>
                <em>{service.department}</em>
                {officialCategoryLabels.has(service.category) && (
                  <small className="service-category-tag">
                    {service.category}
                  </small>
                )}
              </span>
              <b>{internalText(catalogSegment, "action", "Acessar →")}</b>
            </Link>
          ))}
        </div>
        {scoped.length === 0 && (
          <p className="context-empty">
            {internalText(
              catalogSegment,
              "empty",
              "Nenhum serviço corresponde aos filtros escolhidos.",
            )}
          </p>
        )}
      </section>
      <PortalFooter />
    </main>
  );
}

export function ServiceDirectory({
  mode,
  value,
  initialQuery = "",
  initialCategory = "todos",
}: {
  mode: Mode;
  value: string;
  initialQuery?: string;
  initialCategory?: string;
}) {
  const services = useCatalogServices();
  const serviceCreationOrder = useMemo(() => new Map(services.map((service, index) => [service.id, index])), [services]);
  const introSegment = internalSegment(directoryPage, "internalHero");
  const searchSegment = internalSegment(directoryPage, "contextualSearch");
  const catalogSegment = internalSegment(directoryPage, "internalCatalog");
  const searchItem = internalSearch(searchSegment);
  const audience =
    mode === "audience"
      ? audiences.find((entry) => entry.id === value)
      : undefined;
  const category =
    mode === "category"
      ? categories.find(
          (entry) => slugify(entry.label) === value || entry.id === value,
        ) || (value === "tributos" ? legacyTaxCategory : undefined)
      : undefined;
  const requestedCategory =
    categories.find(
      (entry) =>
        entry.id === initialCategory ||
        slugify(entry.label) === initialCategory,
    )?.label || (initialCategory === "tributos"
      ? "Tributos"
      : initialCategory === "impostos" || initialCategory === "cat-impostos"
        ? "Taxas e Impostos"
        : "todos");
  const [query, setQuery] = useState(initialQuery);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState(
    category?.label || requestedCategory,
  );
  const [audienceFilter, setAudienceFilter] = useState(audience?.id || "todos");
  const [departmentFilter, setDepartmentFilter] = useState("todos");
  const [servicePopularity, setServicePopularity] = useState<
    Record<string, number>
  >({});
  const [sortMode, setSortMode] = useState<DirectorySort>(
    initialQuery ? "relevance" : "nameAsc",
  );
  const [selectionOpen, setSelectionOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const carouselRef = useRef<HTMLDivElement>(null);
  const [carouselColumn, setCarouselColumn] = useState(0);
  const [carouselLayout, setCarouselLayout] = useState<CarouselLayout>({
    rows: 3,
    visibleColumns: 4,
    gap: 16,
  });
  const resetCarouselPosition = () => {
    setCarouselColumn(0);
    carouselRef.current?.scrollTo({ left: 0, behavior: "auto" });
  };
  useEffect(() => {
    let active = true;
    void loadServicePopularity().then((counts) => {
      if (active) setServicePopularity(counts);
    });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    const mobile = window.matchMedia("(max-width: 760px)");
    const wide = window.matchMedia("(min-width: 1500px)");
    const updateLayout = () => {
      setCarouselLayout(
        mobile.matches
          ? { rows: 2, visibleColumns: 2, gap: 12 }
          : { rows: 3, visibleColumns: wide.matches ? 5 : 4, gap: 16 },
      );
      setCarouselColumn(0);
      carouselRef.current?.scrollTo({ left: 0, behavior: "auto" });
    };
    updateLayout();
    mobile.addEventListener("change", updateLayout);
    wide.addEventListener("change", updateLayout);
    return () => {
      mobile.removeEventListener("change", updateLayout);
      wide.removeEventListener("change", updateLayout);
    };
  }, []);
  useLayoutEffect(() => {
    const container = carouselRef.current;
    if (!container) return;

    // Ao reordenar cartões com scroll-snap, alguns navegadores acompanham o
    // cartão que estava visível até a nova posição dele. Forçamos o início
    // novamente após a atualização do DOM para manter a primeira coluna à vista.
    const previousSnapType = container.style.scrollSnapType;
    container.style.scrollSnapType = "none";
    container.scrollTo({ left: 0, behavior: "auto" });
    setCarouselColumn(0);

    const frame = window.requestAnimationFrame(() => {
      if (!container.isConnected) return;
      container.scrollTo({ left: 0, behavior: "auto" });
      container.style.scrollSnapType = previousSnapType;
    });

    return () => {
      window.cancelAnimationFrame(frame);
      if (container.isConnected) {
        container.style.scrollSnapType = previousSnapType;
      }
    };
  }, [
    audienceFilter,
    carouselLayout.rows,
    carouselLayout.visibleColumns,
    categoryFilter,
    departmentFilter,
    query,
    sortMode,
  ]);
  useEffect(() => {
    if (!query.trim()) return;
    const recordSelection = (event: MouseEvent) => {
      const anchor = (
        event.target as Element | null
      )?.closest<HTMLAnchorElement>("a[href]");
      const href = anchor?.getAttribute("href");
      const selectedService = href
        ? services.find((service) => serviceHref(service) === href)
        : undefined;
      if (selectedService) recordServiceSearch(selectedService.id);
    };
    document.addEventListener("click", recordSelection);
    return () => document.removeEventListener("click", recordSelection);
  }, [query, services]);
  const organizations = useMemo(
    () => {
      const organizations = new Map<string, string>();
      services
        .filter(
          (service) =>
            matchesCategory(service, categoryFilter) &&
            (audienceFilter === "todos" ||
              serviceAudiences(service).includes(audienceFilter)),
        )
        .forEach((service) => {
          const organization = organizationForService(service);
          organizations.set(organization.id, organization.label);
        });
      return [...organizations].map(([id, label]) => ({ id, label }))
        .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
    },
    [audienceFilter, categoryFilter, services],
  );
  const explicitlyFiltered = useMemo(
    () =>
      services.filter(
        (service) =>
          (audienceFilter === "todos" ||
            serviceAudiences(service).includes(audienceFilter)) &&
          matchesCategory(service, categoryFilter) &&
          (departmentFilter === "todos" ||
            organizationForService(service).id === departmentFilter),
      ),
    [audienceFilter, categoryFilter, departmentFilter, services],
  );
  const searchMatches = useMemo(
    () =>
      query.trim()
        ? searchServices(explicitlyFiltered, query, audiences, searchCategories)
        : [],
    [explicitlyFiltered, query],
  );
  const scoped = useMemo(() => {
    const ranked = query.trim()
      ? searchMatches.map((match) => match.service)
      : [...explicitlyFiltered];
    if (query.trim() && sortMode === "relevance") return ranked;
    return ranked.sort((a, b) => {
      if (sortMode === "newest")
        return (
          (serviceCreationOrder.get(b.id) || 0) -
          (serviceCreationOrder.get(a.id) || 0)
        );
      if (sortMode === "oldest")
        return (
          (serviceCreationOrder.get(a.id) || 0) -
          (serviceCreationOrder.get(b.id) || 0)
        );
      const alphabetical = a.title.localeCompare(b.title, "pt-BR");
      return sortMode === "nameDesc" ? -alphabetical : alphabetical;
    });
  }, [explicitlyFiltered, query, searchMatches, sortMode, serviceCreationOrder]);
  const carouselTotalColumns = Math.ceil(scoped.length / carouselLayout.rows);
  const carouselMaxColumn = Math.max(
    0,
    carouselTotalColumns - carouselLayout.visibleColumns,
  );
  const carouselVisibleStart = scoped.length
    ? carouselColumn * carouselLayout.rows + 1
    : 0;
  const carouselVisibleEnd = Math.min(
    scoped.length,
    (carouselColumn + carouselLayout.visibleColumns) * carouselLayout.rows,
  );
  const carouselStep = () => {
    const container = carouselRef.current;
    return container
      ? (container.clientWidth + carouselLayout.gap) /
          carouselLayout.visibleColumns
      : 0;
  };
  const moveCarousel = (direction: -1 | 1) => {
    const nextColumn = Math.min(
      carouselMaxColumn,
      Math.max(0, carouselColumn + direction),
    );
    carouselRef.current?.scrollTo({
      left: nextColumn * carouselStep(),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
    });
    setCarouselColumn(nextColumn);
  };
  const handleCarouselScroll = () => {
    const container = carouselRef.current;
    const step = carouselStep();
    if (!container || !step) return;
    setCarouselColumn(
      Math.min(
        carouselMaxColumn,
        Math.max(0, Math.round(container.scrollLeft / step)),
      ),
    );
  };
  const selectedAudience =
    audienceFilter === "todos"
      ? undefined
      : audiences.find((entry) => entry.id === audienceFilter);
  const selectionTitle =
    mode === "audience"
      ? selectedAudience?.label || "Todos os serviços"
      : categoryFilter === "todos"
        ? "Todos os serviços"
        : categoryFilter;
  const selectionOptions =
    mode === "audience"
      ? [
          { id: "todos", label: "Todos os serviços", href: "/servicos" },
          ...audiences.map((entry) => ({
            id: entry.id,
            label: entry.label,
            href: `/publicos/${entry.id}`,
          })),
        ].filter((entry) => entry.id !== audienceFilter)
      : mode === "category"
        ? [
            { id: "todos", label: "Todos os serviços", href: "/servicos" },
            ...categories.map((entry) => ({
              id: entry.id,
              label: entry.label,
              href: `/categorias/${slugify(entry.label)}`,
            })),
          ].filter(
            (entry) =>
              entry.label !== categoryFilter &&
              !(entry.id === "todos" && categoryFilter === "todos"),
          )
        : [
            { id: "todos", label: "Todos os serviços", href: "/servicos" },
            ...categories.map((entry) => ({
              id: entry.id,
              label: entry.label,
              href: `/categorias/${slugify(entry.label)}`,
            })),
          ].filter(
            (entry) =>
              entry.label !== categoryFilter &&
              !(entry.id === "todos" && categoryFilter === "todos"),
          );
  const selectionAction =
    mode === "audience" ? "Alterar público" : "Alterar categoria";
  const reset = () => {
    setQuery("");
    setSuggestionsOpen(false);
    setAudienceFilter("todos");
    setCategoryFilter("todos");
    setDepartmentFilter("todos");
    setSortMode("nameAsc");
    setSelectionOpen(false);
    resetCarouselPosition();
    window.history.replaceState(null, "", "/servicos");
  };
  const selectDirectory = (option: {
    id: string;
    label: string;
    href: string;
  }) => {
    setQuery("");
    setDepartmentFilter("todos");
    if (mode === "audience") {
      setAudienceFilter(option.id);
      setCategoryFilter("todos");
    } else {
      setCategoryFilter(option.id === "todos" ? "todos" : option.label);
      setAudienceFilter("todos");
    }
    setSelectionOpen(false);
    resetCarouselPosition();
    window.history.replaceState(null, "", option.href);
  };
  return (
    <main {...rootProps()}>
      <a className="skip" href="#lista-servicos">
        Ir para os serviços
      </a>
      <PortalHeader pageEntry={directoryPage} />
      <section
        className={internalClasses(introSegment, "context-heading")}
        style={internalStyle(introSegment)}
      >
        <nav aria-label="Caminho de navegação">
          <Link href="/">Início</Link>
          <span>›</span>
          <strong>{selectionTitle}</strong>
        </nav>
        <h1>{internalText(introSegment, "title", "Central de Serviços")}</h1>
      </section>
      <section
        className={internalClasses(searchSegment, "context-search")}
        style={internalStyle(searchSegment)}
        aria-labelledby="context-search-title"
      >
        <header
          className={`context-selection${selectionOpen ? " is-open" : ""}`}
        >
          {mode !== "all" ? (
            <button
              type="button"
              className="context-selection-summary"
              aria-expanded={selectionOpen}
              aria-controls="context-selection-options"
              onClick={() => setSelectionOpen((open) => !open)}
            >
              <span className="context-selection-current">
                <strong id="context-search-title">{selectionTitle}</strong>
                <small>
                  {scoped.length} serviço{scoped.length === 1 ? "" : "s"}
                </small>
              </span>
              <span className="context-selection-action">
                {selectionAction}
                <b aria-hidden="true">{selectionOpen ? "−" : "+"}</b>
              </span>
            </button>
          ) : (
            <div className="context-selection-summary context-selection-static">
              <span className="context-selection-current">
                <strong id="context-search-title">{selectionTitle}</strong>
                <small>
                  {scoped.length} serviço{scoped.length === 1 ? "" : "s"}
                </small>
              </span>
            </div>
          )}
          {selectionOpen && selectionOptions.length > 0 && (
            <nav
              id="context-selection-options"
              className="context-selection-options"
              aria-label={
                mode === "audience" ? "Outros públicos" : "Outras categorias"
              }
            >
              {selectionOptions.map((option) => (
                <Link
                  key={option.id}
                  href={option.href}
                  onClick={(event) => {
                    event.preventDefault();
                    selectDirectory(option);
                  }}
                >
                  <span>{option.label}</span>
                  <b aria-hidden="true">→</b>
                </Link>
              ))}
            </nav>
          )}
        </header>
        <button
          type="button"
          className="context-filter-toggle"
          aria-expanded={filtersOpen}
          aria-controls="context-filters"
          onClick={() => setFiltersOpen((open) => !open)}
        >
          <span>Buscar e filtrar</span>
          <b aria-hidden="true">{filtersOpen ? "↑" : "↓"}</b>
        </button>
        <div
          id="context-filters"
          className={`context-filter-grid${filtersOpen ? " is-open" : ""}`}
        >
          <div
            className="context-query-wrap"
            onMouseEnter={() => setSuggestionsOpen(true)}
            onMouseLeave={() => setSuggestionsOpen(false)}
            onFocusCapture={() => setSuggestionsOpen(true)}
          >
            <label className="context-query">
              Buscar por serviço
              <input
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setSuggestionsOpen(true);
                  resetCarouselPosition();
                }}
                placeholder={searchItem?.placeholder || "Digite para buscar"}
                aria-controls="directory-search-suggestions"
              />
            </label>
            {suggestionsOpen && (
              <SearchSuggestions
                id="directory-search-suggestions"
                query={query}
                services={explicitlyFiltered}
                audiences={audiences}
                categories={searchCategories}
                popularity={servicePopularity}
                onClose={() => setSuggestionsOpen(false)}
                onSelect={() => setSuggestionsOpen(false)}
              />
            )}
          </div>
          <label>
            Público
            <select
              value={audienceFilter}
              onChange={(event) => {
                setAudienceFilter(event.target.value);
                setDepartmentFilter("todos");
                resetCarouselPosition();
              }}
            >
              <option value="todos">Todos</option>
              {audiences.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Categoria
            <select
              value={categoryFilter}
              onChange={(event) => {
                setCategoryFilter(event.target.value);
                setDepartmentFilter("todos");
                resetCarouselPosition();
              }}
            >
              <option value="todos">Todas</option>
              {categoryFilter === "Tributos" && <option value="Tributos">Tributos</option>}
              {categories.map((entry) => (
                <option key={entry.id} value={entry.label}>
                  {entry.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Órgão responsável
            <select
              value={departmentFilter}
              onChange={(event) => {
                setDepartmentFilter(event.target.value);
                resetCarouselPosition();
              }}
            >
              <option value="todos">Todos os órgãos</option>
              {organizations.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}
                </option>
              ))}
            </select>
          </label>
          <button type="button" onClick={reset}>
            {searchItem?.buttonText || "Limpar"}
          </button>
        </div>
      </section>
      <section
        id="lista-servicos"
        className={internalClasses(catalogSegment, "context-results")}
        style={internalStyle(catalogSegment)}
      >
        <header>
          <div className="context-results-tools">
            <p aria-live="polite">
              Exibindo{" "}
              <strong>
                {carouselVisibleStart}–{carouselVisibleEnd}
              </strong>{" "}
              de {scoped.length} resultado{scoped.length === 1 ? "" : "s"}
            </p>
            <div className="context-sort" aria-label="Ordenar serviços">
              <button
                type="button"
                className={
                  sortMode === "nameAsc" || sortMode === "nameDesc"
                    ? "active"
                    : ""
                }
                aria-pressed={sortMode === "nameAsc" || sortMode === "nameDesc"}
                aria-label={
                  sortMode === "nameDesc"
                    ? "Nomes ordenados de Z a A. Pressione para ordenar de A a Z"
                    : "Nomes ordenados de A a Z. Pressione para ordenar de Z a A"
                }
                onClick={() => {
                  setSortMode((current) =>
                    current === "nameAsc" ? "nameDesc" : "nameAsc",
                  );
                  resetCarouselPosition();
                }}
              >
                Nome{" "}
                <b aria-hidden="true">{sortMode === "nameDesc" ? "↑" : "↓"}</b>
              </button>
              <button
                type="button"
                className={
                  sortMode === "newest" || sortMode === "oldest" ? "active" : ""
                }
                aria-pressed={sortMode === "newest" || sortMode === "oldest"}
                aria-label={
                  sortMode === "oldest"
                    ? "Ordenar dos serviços mais antigos aos mais novos"
                    : "Ordenar dos serviços mais novos aos mais antigos"
                }
                onClick={() => {
                  setSortMode((current) =>
                    current === "newest" ? "oldest" : "newest",
                  );
                  resetCarouselPosition();
                }}
              >
                Novos{" "}
                <b aria-hidden="true">{sortMode === "oldest" ? "↑" : "↓"}</b>
              </button>
            </div>
          </div>
          <b role="status" aria-live="polite">
            {selectionTitle}
          </b>
        </header>
        <div
          className={`service-carousel${carouselColumn === 0 ? " at-start" : ""}${carouselColumn >= carouselMaxColumn ? " at-end" : ""}`}
        >
          <button
            type="button"
            className="service-carousel-arrow previous"
            onClick={() => moveCarousel(-1)}
            disabled={carouselColumn === 0}
            aria-label="Mostrar coluna anterior"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M5 12h14m-6-6 6 6-6 6" />
            </svg>
          </button>
          <div
            ref={carouselRef}
            className="context-service-grid service-carousel-track"
            onScroll={handleCarouselScroll}
          >
            {scoped.map((service) => (
              <Link
                className="context-service-card"
                key={service.id}
                href={serviceHref(service)}
                {...serviceLinkProps(service)}
              >
                <i aria-hidden="true">+</i>
                <span>
                  <small className="service-public-tag">
                    {serviceAudienceLabel(service)}
                  </small>
                  <strong>{service.title}</strong>
                  <em>{service.department}</em>
                  {officialCategoryLabels.has(service.category) && (
                    <small className="service-category-tag">
                      {service.category}
                    </small>
                  )}
                </span>
                <b>{internalText(catalogSegment, "action", "Acessar →")}</b>
              </Link>
            ))}
          </div>
          <button
            type="button"
            className="service-carousel-arrow next"
            onClick={() => moveCarousel(1)}
            disabled={carouselColumn >= carouselMaxColumn}
            aria-label="Mostrar próxima coluna"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M5 12h14m-6-6 6 6-6 6" />
            </svg>
          </button>
        </div>
        {scoped.length === 0 && (
          <p className="context-empty">
            {internalText(
              catalogSegment,
              "empty",
              "Nenhum serviço corresponde aos filtros escolhidos.",
            )}
          </p>
        )}
      </section>
      <PortalFooter />
    </main>
  );
}

function ServiceStartCta() {
  return (
    <b className="service-reference-cta">
      INICIAR <span aria-hidden="true">↗</span>
    </b>
  );
}

function ServiceContactSection({ service, showHeading = true }: { service: Service; showHeading?: boolean }) {
  if (service.workbookCells) {
    const cells = service.workbookCells;
    const phone = cells["Telefone"];
    const phoneNumber = phone.match(/\(\d{2}\)\s*\d{4,5}-\d{4}/)?.[0];
    const extension = phone.match(/ramal\s*(\d+)/i)?.[1];
    const phoneHref = phoneNumber ? `tel:+55${phoneNumber.replace(/\D/g, "")}${extension ? `;ext=${extension}` : ""}` : /\d/.test(phone) ? `tel:+55${phone.replace(/\D/g, "")}` : undefined;
    const email = cells["E-mail do setor/unidade"];
    const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    return (
      <section id="canais" className="service-contact-section">
        {showHeading && <h2>{serviceEditGroups[2].slice(3)}</h2>}
        <div className="service-channel-list">
          <div className="service-contact-office">
            <span>{serviceFieldLabel("department")}</span>
            <strong {...workbookFieldProps(service, "Setor/Unidade responsável no SEI")}>{serviceValue(cells["Setor/Unidade responsável no SEI"], "Setor/Unidade responsável no SEI")}</strong>
            {cells["Secretaria responsável"] && <small {...workbookFieldProps(service, "Secretaria responsável")}>{serviceValue(cells["Secretaria responsável"], "Secretaria responsável")}</small>}
          </div>
          <div className="service-contact-columns">
            <div className="service-contact-column">
              <div>
                <div className="service-contact-channel-row">
                  <span className="contact-label"><ContactIcon kind="phone" /> {serviceFieldLabel("phone")}</span>
                  {phoneHref
                    ? <a href={phoneHref} {...workbookFieldProps(service, "Telefone")}>{serviceValue(phone, "Telefone")}</a>
                    : <strong {...workbookFieldProps(service, "Telefone")}>{serviceValue(phone, "Telefone")}</strong>}
                </div>
                {cells["Ramal"] && <div className="service-contact-channel-row">
                  <span className="contact-label">Ramal</span>
                  <strong {...workbookFieldProps(service, "Ramal")}>{serviceValue(cells["Ramal"], "Ramal")}</strong>
                </div>}
              </div>
              <div>
                <span className="contact-label"><ContactIcon kind="email" /> {serviceFieldLabel("email")}</span>
                {validEmail
                  ? <a href={`mailto:${email}`} {...workbookFieldProps(service, "E-mail do setor/unidade")}>{serviceValue(email, "E-mail do setor/unidade")}</a>
                  : <strong {...workbookFieldProps(service, "E-mail do setor/unidade")}>{serviceValue(email, "E-mail do setor/unidade")}</strong>}
              </div>
            </div>
            <div className="service-contact-column">
              {service.directEdit?.fields.responsibleAddress !== undefined && <div><span>{serviceFieldLabel("responsibleAddress")}</span><address>{serviceValue(service.directEdit.fields.responsibleAddress)}</address></div>}
              {service.directEdit?.fields.responsibleHours && <div><span>{serviceFieldLabel("responsibleHours")}</span><strong>{serviceValue(service.directEdit.fields.responsibleHours)}</strong></div>}
              <div>
                <span>Plataforma</span>
                <strong {...workbookFieldProps(service, "Plataforma")}>{serviceValue(cells["Plataforma"], "Plataforma")}</strong>
              </div>
              {workbookHasHours(service) && (service.id === "1doc-limpeza-publica" || !serviceWhereWhen(service, contactForService(service)).presencial || service.directEdit?.layout.whereWhen === false) && <div>
                <span>{serviceFieldLabel("hours")}</span>
                <strong><WorkbookWhereWhenHours service={service} /></strong>
              </div>}
            </div>
          </div>
        </div>
      </section>
    );
  }
  const contact = contactForService(service);
  const whatsapp = serviceWhereWhen(service, contact).whatsapp;
  const whatsappLink = whatsapp ? whatsappHref(whatsapp) : undefined;
  const phoneNumber = contact.phone.match(/\(\d{2}\)\s*\d{4,5}-\d{4}/)?.[0];
  const phoneHref = phoneNumber ? `tel:+55${phoneNumber.replace(/\D/g, "")}` : undefined;
  const extension = contact.phone.match(/,\s*ramal\s*(\d+)/i)?.[1];
  const whatsappNumber = whatsapp?.match(/\(\d{2}\)\s*\d{4,5}-\d{4}/)?.[0] || whatsapp;

  return (
    <section id="canais" className="service-contact-section">
      {showHeading && <h2>{serviceEditGroups[2].slice(3)}</h2>}
      <div className="service-channel-list">
        <div className="service-contact-office">
          <span>{serviceFieldLabel("department")}</span>
          <strong>{serviceValue(contact.name)}</strong>
          {contact.officeName && !/^(?:[A-Z]{2,8}\s*[-—]\s*)?Secretaria(?: Municipal)?\b/i.test(contact.name) && (
            <small>{serviceFieldLabel("secretariat")}: {contact.officeName}</small>
          )}
        </div>
        <div className="service-contact-columns">
          <div className="service-contact-column">
            <div>
              <div className="service-contact-channel-row">
                <span className="contact-label"><ContactIcon kind="phone" /> {serviceFieldLabel("phone")}</span>
                {service.directEdit?.fields.phone !== undefined ? phoneHref ? <a href={phoneHref}>{serviceValue(contact.phone)}</a> : <strong>{serviceValue(contact.phone)}</strong> : phoneHref && phoneNumber ? (
                  <span className="service-contact-phone-links">
                    <a href={phoneHref}>{phoneNumber}</a>
                    {extension && (
                      <a className="contact-extension-link" href={`${phoneHref};ext=${extension}`}>{`${contact.extensionLabel || "ramal"} ${extension}`}</a>
                    )}
                  </span>
                ) : <strong>{serviceValue(contact.phone)}</strong>}
              </div>
              {whatsapp && (
                <div className="service-contact-channel-row">
                  <span className="contact-label"><ContactIcon kind="whatsapp" /> WhatsApp</span>
                  {whatsappLink
                    ? <a href={whatsappLink} target="_blank" rel="noopener noreferrer">{whatsappNumber}</a>
                    : <strong>{whatsappNumber}</strong>}
                </div>
              )}
              {service.id.startsWith("planilha-") && service.channels?.map((channel) => (
                channel.url?.startsWith("tel:") ? (
                  <div key={channel.label} className="service-contact-extra-phone">
                    <span className="contact-label"><ContactIcon kind="phone" /> {channel.label}: </span><a href={channel.url}>{channel.value}</a>
                  </div>
                ) : null
              ))}
            </div>
            {(contact.email || service.directEdit?.fields.email !== undefined) && (
              <div>
                <span className="contact-label"><ContactIcon kind="email" /> {serviceFieldLabel("email")}</span>
                {/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email!)
                  ? <a href={`mailto:${contact.email}`}>{contact.email}</a>
                  : <strong className="service-pending-information">{serviceValue(contact.email)}</strong>}
              </div>
            )}
          </div>
          <div className="service-contact-column">
            {service.directEdit?.fields.platform !== undefined && <div><span>{serviceFieldLabel("platform")}</span><strong>{serviceValue(service.destination)}</strong></div>}
            {service.directEdit?.fields.responsibleHours && <div><span>{serviceFieldLabel("responsibleHours")}</span><strong>{serviceValue(service.directEdit.fields.responsibleHours)}</strong></div>}
            <div>
              <span>{serviceFieldLabel("address")}</span>
              <address>{serviceValue(contact.address)}</address>
            </div>
            <div>
              <span>Mais informações</span>
              <a href={contact.officialUrl} target="_blank" rel="noreferrer">
                Ver contatos no site da Prefeitura ↗
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function ServiceRequestNotice({
  service,
  repeated = false,
}: {
  service: Service;
  repeated?: boolean;
}) {
  if ((!service.url || (service.workbookCells && !/^https?:\/\//i.test(service.url))) && service.directEdit?.fields.accessUrl === undefined) return null;

  return (
    <a
      className={`service-reference-notice${repeated ? " service-reference-notice-repeat" : ""}`}
      href={service.url || undefined}
      aria-disabled={!service.url || undefined}
      target="_blank"
      rel="noreferrer"
      onClick={(event) => { if (!service.url) event.preventDefault(); else trackServiceStart(service); }}
    >
      <span>{(repeated ? service.directEdit?.layout.repeatedNoticeText : service.directEdit?.layout.requestNoticeText) ?? serviceRequestNoticeText(service, repeated)}</span>
      <ServiceStartCta />
    </a>
  );
}

function ServiceManualNotice({
  service,
  contactHref = "#canais",
}: {
  service: Service;
  contactHref?: string;
}) {
  if (seiLinkChoice(service) !== "Sim") return null;

  const isSei = service.requestSystem === "sei";

  return (
    <Link
      className="service-sei-guide"
      href={service.directEdit?.layout.manualHref ?? (isSei ? "/manual-sei" : contactHref)}
    >
      <span className="service-sei-guide-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24">
          <path d="M6 3h8l4 4v14H6zM14 3v5h4" />
          <path d="M9 12h6M9 16h5" />
        </svg>
      </span>
      <span className="service-sei-guide-copy">
        <strong>Dúvidas para realizar o processo?</strong>
      </span>
      <b aria-hidden="true">→</b>
    </Link>
  );
}

function EditorialAttendanceSection({ service }: { service: Service }) {
  const values = serviceEditValues(service);
  const same = values.attendanceUnitMode === sameAttendanceUnit;
  const value = (label: string, text: string, kind?: "phone" | "email" | "whatsapp") => {
    const phone = text.match(/\(\d{2}\)\s*\d{4,5}-\d{4}/)?.[0];
    const extension = text.match(/ramal\s*(\d+)/i)?.[1];
    const href = kind === "email" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text) ? `mailto:${text}` : kind === "whatsapp" ? whatsappHref(text) : kind === "phone" && phone ? `tel:+55${phone.replace(/\D/g, "")}${extension ? `;ext=${extension}` : ""}` : undefined;
    return <div><dt>{label}</dt><dd style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{href ? <a href={href}>{text}</a> : serviceValue(text)}</dd></div>;
  };
  return <>
    <section id={service.id === "1doc-limpeza-publica" ? "canais" : "onde-quando"} className="service-where-when">
      <h2>{serviceEditGroups[2].slice(3)}</h2>
      {service.directEdit?.layout.whereWhen && service.directEdit.layout.digital && /^https?:\/\//i.test(service.url) && <div className="service-request-digital"><h3>Atendimento digital</h3><ServiceRequestNotice service={service} repeated /></div>}
      <div className="service-request-presencial">
        <h3>Atendimento presencial</h3>
        <div id={same && service.id !== "1doc-limpeza-publica" ? "canais" : undefined} className="service-request-option"><dl>
          {value(same ? serviceFieldLabel("department") : "Local", same ? values.department : values.attendanceUnit)}
          {same && value(serviceFieldLabel("secretariat"), values.secretariat)}
          {value(serviceFieldLabel("address"), values.address)}
          {value(serviceFieldLabel("hours"), values.hours)}
          {value(serviceFieldLabel("phone"), same ? values.phone : values.attendancePhone, "phone")}
          {values.attendanceWhatsapp && value("WhatsApp", values.attendanceWhatsapp, "whatsapp")}
          {value(serviceFieldLabel("email"), same ? values.email : values.attendanceEmail, "email")}
          {same && value(serviceFieldLabel("platform"), values.platform)}
        </dl></div>
      </div>
      {!!service.whereWhenItems?.length && !(service.directEdit?.layout.digital && service.directEdit.layout.presencial) && <div className="service-schedule-grid">
        {service.whereWhenItems.map((item, index) => <article className={`service-schedule-item${item.wide ? " service-schedule-item-wide" : ""}`} key={index}>
          <div className="service-schedule-heading"><strong>{item.label}</strong>{item.schedule && <span>{item.schedule}</span>}</div><p>{item.description}</p>
        </article>)}
      </div>}
    </section>
    {!same && <ServiceContactSection service={service} showHeading={false} />}
  </>;
}

function ServiceWhereWhenSection({ service, mergeContact = false }: { service: Service; mergeContact?: boolean }) {
  if (service.workbookCells) {
    const cells = service.workbookCells;
    const contact = contactForService(service);
    const details = { ...serviceWhereWhen(service, contact), ...(service.directEdit ? { digital: service.directEdit.layout.digital, presencial: service.directEdit.layout.presencial } : {}) };
    return (
      <section id="onde-quando" className="service-where-when" {...workbookWhereWhenPresentationProps(cells, service)}>
        <h2>{serviceEditGroups[2].slice(3)}</h2>
        <WorkbookWhereWhenIntro service={service} className="service-where-when-intro" />
        <div className="service-request-options">
          {details.digital && /^https?:\/\//i.test(service.url) && <div className="service-request-digital">
            <h3>Atendimento digital</h3>
            <ServiceRequestNotice service={service} repeated />
          </div>}
          {(details.presencial || mergeContact) && <div className="service-request-presencial">
            <h3>Atendimento presencial</h3>
            <div className="service-request-option"><dl>
              <div><dt>{serviceFieldLabel("department")}</dt><dd {...workbookFieldProps(service, "Setor/Unidade responsável no SEI")}>{serviceValue(cells["Setor/Unidade responsável no SEI"], "Setor/Unidade responsável no SEI")}</dd></div>
              {workbookHasHours(service) && <div><dt>{serviceFieldLabel("hours")}</dt><dd><WorkbookWhereWhenHours service={service} /></dd></div>}
              {mergeContact && <>
                {cells["Secretaria responsável"] && <div><dt>{serviceFieldLabel("secretariat")}</dt><dd {...workbookFieldProps(service, "Secretaria responsável")}>{serviceValue(cells["Secretaria responsável"], "Secretaria responsável")}</dd></div>}
                <div><dt className="contact-label"><ContactIcon kind="phone" /> {serviceFieldLabel("phone")}</dt><dd className="service-request-contact-links">
                  {/\d/.test(cells["Telefone"])
                    ? <a href={`tel:+55${cells["Telefone"].replace(/\D/g, "")}`} {...workbookFieldProps(service, "Telefone")}>{serviceValue(cells["Telefone"], "Telefone")}</a>
                    : <span {...workbookFieldProps(service, "Telefone")}>{serviceValue(cells["Telefone"], "Telefone")}</span>}
                </dd></div>
                {cells["Ramal"] && <div><dt>Ramal</dt><dd {...workbookFieldProps(service, "Ramal")}>{serviceValue(cells["Ramal"], "Ramal")}</dd></div>}
                <div><dt className="contact-label"><ContactIcon kind="email" /> {serviceFieldLabel("email")}</dt><dd className="service-request-emails">
                  {/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cells["E-mail do setor/unidade"])
                    ? <a href={`mailto:${cells["E-mail do setor/unidade"]}`} {...workbookFieldProps(service, "E-mail do setor/unidade")}>{serviceValue(cells["E-mail do setor/unidade"], "E-mail do setor/unidade")}</a>
                    : <span {...workbookFieldProps(service, "E-mail do setor/unidade")}>{serviceValue(cells["E-mail do setor/unidade"], "E-mail do setor/unidade")}</span>}
                </dd></div>
                <div><dt>Plataforma</dt><dd {...workbookFieldProps(service, "Plataforma")}>{serviceValue(cells["Plataforma"], "Plataforma")}</dd></div>
              </>}
            </dl></div>
          </div>}
        </div>
      </section>
    );
  }
  const contact = contactForService(service);
  const details = { ...serviceWhereWhen(service, contact), ...(service.directEdit ? { digital: service.directEdit.layout.digital, presencial: service.directEdit.layout.presencial } : {}) };
  const hasSchedule = Boolean(service.whereWhenItems?.length);
  const phoneValues = [...new Set([details.phone, ...(mergeContact ? [contact.phone] : [])].filter((value): value is string => Boolean(value)))];
  const phones = phoneValues.filter((value) => !phoneValues.some((other) => other !== value && other.startsWith(`${value}, ramal`)));
  const contactEmails = mergeContact ? extractEmailAddresses(contact.email) : [];
  const emails = [...new Set([...details.emails, ...contactEmails])];
  const emailLabel = details.emails.length === 0 && contactEmails.length > 0
    ? contact.emailLabel || "E-mail"
    : "E-mail";
  const whatsappLink = details.whatsapp ? whatsappHref(details.whatsapp) : undefined;

  return (
    <section id="onde-quando" className="service-where-when">
      <h2>{serviceEditGroups[2].slice(3)}</h2>
      {hasSchedule && !(details.digital && details.presencial) ? (
        <>
          <p>{serviceValue(service.whereWhen)}</p>
          <div className="service-schedule-grid">
            {service.whereWhenItems?.map((item) => (
              <article
                className={`service-schedule-item${item.wide ? " service-schedule-item-wide" : ""}`}
                key={`${item.label}-${item.schedule || item.description}`}
              >
                <div className="service-schedule-heading">
                  <strong>{item.label}</strong>
                  {item.schedule && <span>{item.schedule}</span>}
                </div>
                <p>{item.description}</p>
              </article>
            ))}
          </div>
          {service.url && <ServiceRequestNotice service={service} repeated />}
        </>
      ) : details.digital || details.presencial ? (
        <>
          <p className="service-where-when-intro">
            {service.directEdit?.fields.whereWhen !== undefined ? serviceValue(service.whereWhen) : details.digital && details.presencial
              ? "Você pode solicitar este serviço pela internet ou presencialmente."
              : details.digital
                ? "Você pode solicitar este serviço pela internet."
                : "Você pode solicitar este serviço presencialmente."}
          </p>
          <div className="service-request-options">
            {details.digital && (
              <div className="service-request-digital">
                <h3>Atendimento digital</h3>
                <ServiceRequestNotice service={service} repeated />
              </div>
            )}
            {details.presencial && (
              <div className="service-request-presencial">
                <h3>Atendimento presencial</h3>
                <div className="service-request-option">
                  <dl>
                  <div><dt>Local</dt><dd>{details.local}</dd></div>
                  {mergeContact && contact.officeName && contact.name !== details.local && !/^SAC - SAC Municipal$/i.test(contact.name) && (
                  <div><dt>{serviceFieldLabel("department")}</dt><dd>{contact.name}</dd></div>
                  )}
                  <div><dt>{serviceFieldLabel("address")}</dt><dd>{serviceValue(details.address)}</dd></div>
                  <div><dt>{serviceFieldLabel("hours")}</dt><dd className={details.hours.startsWith("*") ? "service-pending-information" : undefined}>{serviceValue(details.hours)}</dd></div>
                  {phones.length > 0 ? (
                    <div><dt className="contact-label"><ContactIcon kind="phone" /> {serviceFieldLabel("phone")}</dt><dd className="service-request-contact-links">{phones.map((phone) => {
                      const number = phone.match(/\(\d{2}\)\s*\d{4,5}-\d{4}/)?.[0];
                      const extension = phone.match(/,\s*ramal\s*(\d+)/i)?.[1];
                      if (service.directEdit?.fields.phone !== undefined) return <span key={phone}>{number ? <a href={`tel:+55${number.replace(/\D/g, "")}`}>{serviceValue(phone)}</a> : serviceValue(phone)}</span>;
                      if (!number) return <span key={phone}>{serviceValue(phone, "Telefone")}</span>;
                      const href = `tel:+55${number.replace(/\D/g, "")}`;
                      return <span className="service-request-phone" key={phone}>
                        <a href={href}>{number}</a>
                        {extension && <a className="contact-extension-link" href={`${href};ext=${extension}`}>{`ramal ${extension}`}</a>}
                      </span>;
                    })}</dd></div>
                  ) : service.directEdit?.fields.phone !== undefined && <div><dt className="contact-label"><ContactIcon kind="phone" /> {serviceFieldLabel("phone")}</dt><dd>{serviceValue(undefined)}</dd></div>}
                  {details.whatsapp && <div><dt className="contact-label"><ContactIcon kind="whatsapp" /> WhatsApp</dt><dd>{whatsappLink
                    ? <a className="contact-whatsapp-link" href={whatsappLink} target="_blank" rel="noopener noreferrer">{details.whatsapp}</a>
                    : details.whatsapp}</dd></div>}
                  {emails.length > 0 ? (
                    <div><dt className="contact-label"><ContactIcon kind="email" /> {emailLabel}</dt><dd className="service-request-emails">{emails.map((email) => (
                      <a href={`mailto:${email}`} key={email}>{serviceValue(email, "E-mail do setor/unidade")}</a>
                    ))}</dd></div>
                  ) : service.directEdit?.fields.email !== undefined && <div><dt className="contact-label"><ContactIcon kind="email" /> {emailLabel}</dt><dd>{serviceValue(undefined)}</dd></div>}
                  {mergeContact && (
                    <>{service.directEdit?.fields.platform !== undefined && <div><dt>{serviceFieldLabel("platform")}</dt><dd>{serviceValue(service.destination)}</dd></div>}
                    <div><dt>Mais informações</dt><dd><a href={contact.officialUrl} target="_blank" rel="noreferrer">Ver contatos no site da Prefeitura ↗</a></dd></div></>
                  )}
                  </dl>
                </div>
              </div>
            )}
          </div>
        </>
      ) : (
        <p className={service.whereWhen?.startsWith("*") ? "service-pending-information" : undefined}>{serviceValue(service.whereWhen)}</p>
      )}
    </section>
  );
}

function availableRequestSteps(service: Service): string[] {
  return (service.steps || []).filter((entry) =>
    entry.trim() && !entry.trim().startsWith("*") && !/^etapas ainda não informadas\.?$/i.test(entry.trim()),
  );
}

function ServiceBackButton() {
  return (
    <button
      type="button"
      className="service-back-button"
      onClick={() => {
        if (window.history.length > 1) window.history.back();
        else window.location.assign("/");
      }}
    >
      <svg aria-hidden="true" viewBox="0 0 18 18" fill="none">
        <path d="M15 9H3m0 0 4-4M3 9l4 4" />
      </svg>
      Voltar
    </button>
  );
}

function ServiceFadePosition({ anchorId = "canais" }: { anchorId?: string }) {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".service-detail-page");
    const anchor = root?.querySelector<HTMLElement>(`#${anchorId}`) ?? root?.querySelector<HTMLElement>("#informacoes");
    if (!root || !anchor) return;

    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const offset = anchor.getBoundingClientRect().top - root.getBoundingClientRect().top;
        root.style.setProperty("--service-fade-start", `${Math.max(0, Math.round(offset))}px`);
      });
    };
    const observer = new ResizeObserver(update);
    observer.observe(root);
    observer.observe(anchor);
    window.addEventListener("resize", update);
    update();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [anchorId]);

  return null;
}

function serviceTutorials(service: Service) {
  return tutorialVideoFields.flatMap((field) => {
    const video = tutorialVideoForService(service, field);
    const src = tutorialVideoSrc(video);
    return src ? [{ ...vacationTutorials[field], src, isDefault: Boolean(defaultTutorialFile(video)) }] : [];
  });
}

function ServiceTutorials({ tutorials }: { tutorials: ReturnType<typeof serviceTutorials> }) {
  if (!tutorials.length) return null;
  return (
    <div className="service-tutorials">
      {tutorials.map(({ sectionId, title, src, isDefault }) => (
        <section id={sectionId} key={sectionId}>
          <h2 id={`${sectionId}-title`}>{title}</h2>
          <video className="service-tutorial-video" src={src} controls playsInline preload="metadata" aria-labelledby={`${sectionId}-title`} {...(isDefault ? { width: 480, height: 848 } : {})}>
            Seu navegador não oferece reprodução de vídeo.
          </video>
        </section>
      ))}
    </div>
  );
}

function RichServiceDetail({ service }: { service: Service }) {
  const services = useCatalogServices();
  const heroSegment = internalSegment(detailPage, "serviceHero");
  const contentSegment = internalSegment(detailPage, "serviceContent");
  const relatedServices = services.filter((entry) =>
    service.relatedServiceIds?.includes(entry.id),
  );
  const contact = contactForService(service);
  const location = serviceWhereWhen(service, contact);
  const requestSteps = availableRequestSteps(service);
  const hasInPersonCard = Boolean(service.whereWhen) && location.presencial &&
    (!service.whereWhenItems?.length || location.digital);
  const mergeContact = service.directEdit?.layout.mergeContact ?? (hasInPersonCard && sameInPersonServiceOffice(location.local, contact.name) &&
    !(service.workbookCells && service.id === "1doc-limpeza-publica"));
  const hasWhereWhen = service.directEdit?.layout.whereWhen ?? Boolean(service.whereWhen);
  const tutorials = serviceTutorials(service);

  return (
    <main {...rootProps("service-detail-page")}>
      <ServiceFadePosition key={service.id} anchorId={mergeContact ? "informacoes" : "canais"} />
      <a className="skip" href="#conteudo-servico">
        Ir para o conteúdo do serviço
      </a>
      <PortalHeader />
      <article
        id="conteudo-servico"
        className={`${internalClasses(heroSegment, "service-detail")} service-detail-rich`}
        style={internalStyle(heroSegment)}
      >
        <div className="service-back-row"><ServiceBackButton /><ShareServiceButton title={service.title} /></div>
        <header>
          <div>
            <small>{serviceAudienceLabel(service) || service.category}</small>
            <h1 {...workbookFieldProps(service, "Nome do serviço consolidado")}>{service.title}</h1>
            <p {...workbookFieldProps(service, "O que é")} className={service.summary?.startsWith("*") || !service.summary ? "service-pending-information" : undefined}>{serviceValue(service.summary)}</p>
          </div>
        </header>

        <ServiceRequestNotice service={service} />
        <ServiceManualNotice service={service} contactHref={mergeContact ? "#onde-quando" : "#canais"} />

        <div
          className={internalClasses(contentSegment, "service-detail-layout")}
          style={internalStyle(contentSegment)}
        >
          <nav aria-label="Nesta página">
            <strong>Nesta página</strong>
            <a href="#o-que-e">{serviceSectionLabels.about}</a>
            {tutorials.map(({ sectionId, title }) => <a key={sectionId} href={`#${sectionId}`}>{title}</a>)}
            <a href="#quem-pode">{serviceSectionLabels.audience}</a>
            <a href="#documentos">{serviceSectionLabels.documents}</a>
            <a href="#como-solicitar">{serviceSectionLabels.steps}</a>
            {hasServiceSecondStage(service) && <a href="#etapa-2">{secondStageTitle}</a>}
            <a href="#informacoes">Prazos e custos</a>
            {(hasWhereWhen || service.directEdit?.fields.attendanceUnitMode !== undefined) && (
              <a href="#onde-quando">{service.id === "1doc-limpeza-publica" ? "Dias e horários da coleta" : serviceEditGroups[2].slice(3)}</a>
            )}
            {!service.directEdit?.fields.attendanceUnitMode && !mergeContact && (!hasWhereWhen || service.id === "1doc-limpeza-publica") && <a href="#canais">{serviceEditGroups[2].slice(3)}</a>}
            {service.directEdit?.fields.attendanceUnitMode && service.id === "1doc-limpeza-publica" && <a href="#canais">{serviceEditGroups[2].slice(3)}</a>}
            {(service.legislation?.length || service.legislationNotice) && (
              <a href="#legislacao">{serviceFieldLabel("legislation")}</a>
            )}
            {relatedServices.length > 0 && (
              <a href="#relacionados">Serviços relacionados</a>
            )}
            <a href="#quer-saber-mais">Quer saber mais?</a>
          </nav>

          <div className="service-detail-content">
            <section id="o-que-e">
              <h2>{serviceSectionLabels.about}</h2>
              <p {...workbookFieldProps(service, "O que é")} className={!service.summary || service.summary.startsWith("*") ? "service-pending-information" : undefined}>{serviceValue(service.summary)}</p>
            </section>
            <ServiceTutorials tutorials={tutorials} />
            <section id="quem-pode">
              <h2>{serviceSectionLabels.audience}</h2>
              <p {...workbookFieldProps(service, "Quem pode solicitar2")} className={service.eligibility?.startsWith("*") || !service.eligibility ? "service-pending-information" : undefined}>{serviceValue(service.eligibility)}</p>
            </section>
            <section id="documentos">
              <h2>{serviceSectionLabels.documents}</h2>
              <ul>
                <ServiceDocumentItems service={service} />
              </ul>
            </section>
            <section id="como-solicitar">
              <h2>{serviceSectionLabels.steps}</h2>
              {service.workbookCells || service.directEdit?.fields.steps !== undefined ? (
                <ol className="service-steps" {...workbookFieldProps(service, "Como solicitar - etapas")}>
                  {workbookStepParts(serviceDisplayValue(service.directEdit?.fields.steps ?? service.workbookCells?.["Como solicitar - etapas"])).map((step, index) => (
                    <li key={index}>
                      <b {...(!step.prefix ? { "data-workbook-decoration": true, "aria-hidden": true } : {})}>{step.prefix || index + 1}</b>
                      <span>{isPendingServiceValue(service.directEdit?.fields.steps ?? service.workbookCells?.["Como solicitar - etapas"]) ? serviceValue(step.text) : step.text}</span>
                    </li>
                  ))}
                </ol>
              ) : requestSteps.length ? (
                <ol className="service-steps">
                  {requestSteps.map((entry, index) => (
                    <li key={`${index}-${entry}`}>
                      <b>{index + 1}</b>
                      <span>{serviceValue(entry)}</span>
                    </li>
                  ))}
                </ol>
              ) : <p className="service-pending-information">{serviceValue(PENDING_SERVICE_INFORMATION)}</p>}
            </section>
            <ServiceSecondStage service={service} />
            <section id="informacoes" className="service-facts">
              <div>
                <span>{serviceSectionLabels.cost}</span>
                <strong {...workbookFieldProps(service, "Custo")} className={service.cost?.startsWith("*") || !service.cost ? "service-pending-information" : undefined}>{serviceValue(service.cost, "Custo")}</strong>
              </div>
              <div>
                <span>{serviceSectionLabels.duration}</span>
                <strong {...workbookFieldProps(service, "Prazo")} className={service.duration?.startsWith("*") || !service.duration ? "service-pending-information" : undefined}>{serviceValue(service.duration, "Prazo")}</strong>
              </div>
            </section>
            {service.directEdit?.fields.attendanceUnitMode !== undefined ? <>
              {service.id === "1doc-limpeza-publica" && <CollectionScheduleSection service={service} />}
              <EditorialAttendanceSection service={service} />
            </> : <>{service.id === "1doc-limpeza-publica"
              ? <CollectionScheduleSection service={service} />
              : hasWhereWhen && <ServiceWhereWhenSection service={service} mergeContact={mergeContact} />}
            {!mergeContact && <ServiceContactSection service={service} showHeading={!hasWhereWhen || service.id === "1doc-limpeza-publica"} />}</>}
            {(service.legislation?.length || service.legislationNotice) && (
              <section id="legislacao">
                <h2>{serviceFieldLabel("legislation")}</h2>
                {service.directEdit?.fields.legislation !== undefined ? <div className="service-legislation"><p>{serviceValue(service.directEdit.fields.legislation)}</p></div> : service.legislation?.length ? <div className="service-legislation">
                  {service.legislation.map((law) => (
                    <a
                      key={law.label}
                      href={law.url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <span className="service-legislation-label">{law.label}</span>
                      <span className="service-legislation-arrow" aria-hidden="true">↗</span>
                    </a>
                  ))}
                </div> : null}
                {service.directEdit?.fields.legislation === undefined && !service.legislation?.length && service.legislationNotice && (
                  <p className="service-pending-information">{service.legislationNotice}</p>
                )}
              </section>
            )}
            {relatedServices.length > 0 && (
              <section id="relacionados">
                <h2>Serviços relacionados</h2>
                <div className="service-related-list">
                  {relatedServices.map((related) => (
                    <Link key={related.id} href={serviceHref(related)}>
                      <span>{related.category}</span>
                      <strong>{related.title}</strong>
                      <b>Acessar →</b>
                    </Link>
                  ))}
                </div>
              </section>
            )}
            <ServiceMoreInformation service={service} hasHoursCard={hasWhereWhen && service.id !== "1doc-limpeza-publica"} hasManifestationSection={!serviceAudiences(service).includes("ouvidoria")} />
            <ServiceManifestationNotice service={service} />
            {service.updatedAt && (
              <small className="service-updated">
                Última atualização: {service.updatedAt}
              </small>
            )}
          </div>
        </div>
      </article>
      <PortalFooter />
    </main>
  );
}

export function ServiceDetail({ slug, initialService }: { slug: string; initialService?: Service }) {
  const services = useCatalogServices();
  const heroSegment = internalSegment(detailPage, "serviceHero");
  const contentSegment = internalSegment(detailPage, "serviceContent");
  const foundService = services === builtInServices && initialService
    ? initialService
    : services.find((entry) => (entry.slug || entry.id) === slug) || initialService;
  const service = foundService ? servicePageCopy(foundService) : undefined;
  if (!service)
    return (
      <main {...rootProps()}>
        <a className="skip" href="#servico-nao-encontrado">
          Ir para o conteúdo
        </a>
        <PortalHeader />
        <section id="servico-nao-encontrado" className="service-not-found">
          <h1>Serviço não encontrado</h1>
          <Link href="/">Voltar para a Central</Link>
        </section>
        <PortalFooter />
      </main>
    );
  if (service.detailLayout === "rich" || (!service.detailLayout && (service.id.startsWith("planilha-") || (service.notice && service.documents?.length && service.steps?.length))))
    return <RichServiceDetail service={service} />;
  const requestSteps = availableRequestSteps(service);
  const tutorials = serviceTutorials(service);
  return (
    <main {...rootProps("service-detail-page")}>
      <ServiceFadePosition key={service.id} />
      <a className="skip" href="#conteudo-servico">
        Ir para o conteúdo do serviço
      </a>
      <PortalHeader />
      <article
        id="conteudo-servico"
        className={`${internalClasses(heroSegment, "service-detail")} service-detail-rich service-detail-standard`}
        style={internalStyle(heroSegment)}
      >
        <div className="service-back-row"><ServiceBackButton /><ShareServiceButton title={service.title} /></div>
        <header>
          <div>
            <small>{serviceAudienceLabel(service) || service.category}</small>
            <h1>{service.title}</h1>
            <p className={!service.summary || service.summary.startsWith("*") ? "service-pending-information" : undefined}>
              {serviceValue(service.summary)}
            </p>
          </div>
        </header>

        {(service.url || service.directEdit?.fields.accessUrl !== undefined) && (
          <a
            className="service-reference-notice"
            href={service.url || undefined}
            aria-disabled={!service.url || undefined}
            target="_blank"
            rel="noreferrer"
            onClick={() => trackServiceStart(service)}
          >
            <span>Clique aqui para iniciar a solicitação deste serviço.</span>
            <ServiceStartCta />
          </a>
        )}

        <ServiceManualNotice service={service} />

        <div
          className={internalClasses(contentSegment, "service-detail-layout")}
          style={internalStyle(contentSegment)}
        >
          <nav aria-label="Nesta página">
            <strong>Nesta página</strong>
            <a href="#o-que-e">
              {serviceSectionLabels.about}
            </a>
            {tutorials.map(({ sectionId, title }) => <a key={sectionId} href={`#${sectionId}`}>{title}</a>)}
            <a href="#quem-pode">
              {serviceSectionLabels.audience}
            </a>
            <a href="#documentos">
              {serviceSectionLabels.documents}
            </a>
            <a href="#como-fazer">
              {serviceSectionLabels.steps}
            </a>
            {hasServiceSecondStage(service) && <a href="#etapa-2">{secondStageTitle}</a>}
            <a href="#informacoes">Prazos e custos</a>
            <a href={service.directEdit?.fields.attendanceUnitMode !== undefined ? "#onde-quando" : "#canais"}>{serviceEditGroups[2].slice(3)}</a>
            <a href="#quer-saber-mais">Quer saber mais?</a>
          </nav>
          <div className="service-detail-content">
            <section id="o-que-e">
              <h2>{serviceSectionLabels.about}</h2>
              <p className={!service.summary || service.summary.startsWith("*") ? "service-pending-information" : undefined}>
                {serviceValue(service.summary)}
              </p>
            </section>
            <ServiceTutorials tutorials={tutorials} />
            <section id="quem-pode">
              <h2>
                {serviceSectionLabels.audience}
              </h2>
              <p className={!service.eligibility || service.eligibility.startsWith("*") ? "service-pending-information" : undefined}>
                {serviceValue(service.eligibility)}
              </p>
            </section>
            <section id="documentos">
              <h2>
                {serviceSectionLabels.documents}
              </h2>
              {service.documents?.length ? (
                <ul>
                  <ServiceDocumentItems service={service} />
                </ul>
              ) : (
                <p className="service-pending-information">{serviceValue(PENDING_SERVICE_INFORMATION)}</p>
              )}
            </section>
            <section id="como-fazer">
              <h2>
                {serviceSectionLabels.steps}
              </h2>
              {service.directEdit?.fields.steps !== undefined ? (
                <ol>{(service.steps?.length ? service.steps : [undefined]).map((entry, index) => <li key={index}>{serviceValue(entry)}</li>)}</ol>
              ) : requestSteps.length ? (
                <ol>
                  {requestSteps.map((entry, index) => (
                    <li key={`${index}-${entry}`}>{entry}</li>
                  ))}
                </ol>
              ) : (
                <p className="service-pending-information">{serviceValue(PENDING_SERVICE_INFORMATION)}</p>
              )}
            </section>
            <ServiceSecondStage service={service} />
            <section id="informacoes" className="service-facts">
              <div>
                <span>
                  {serviceSectionLabels.cost}
                </span>
                <strong className={!service.cost || service.cost.startsWith("*") ? "service-pending-information" : undefined}>
                  {serviceValue(service.cost, "Custo")}
                </strong>
              </div>
              <div>
                <span>
                  {serviceSectionLabels.duration}
                </span>
                <strong className={!service.duration || service.duration.startsWith("*") ? "service-pending-information" : undefined}>
                  {serviceValue(service.duration, "Prazo")}
                </strong>
              </div>
            </section>
            {service.directEdit?.fields.attendanceUnitMode !== undefined ? <EditorialAttendanceSection service={service} /> : <ServiceContactSection service={service} />}
            <ServiceMoreInformation service={service} hasManifestationSection={!serviceAudiences(service).includes("ouvidoria")} />
            <ServiceManifestationNotice service={service} />
            {service.updatedAt && (
              <small className="service-updated">
                Última atualização: {service.updatedAt}
              </small>
            )}
          </div>
        </div>
      </article>
      <PortalFooter />
    </main>
  );
}

export { audiences, categories, slugify };
