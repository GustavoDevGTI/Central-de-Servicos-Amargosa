import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { cancelServiceCreation, createEmptyService, editService, initialEditorSnapshot, validateServicePatch, compareServiceContent, restoreServiceContent } from "./service-editor";
import { snapshotServices } from "./catalog-preview";
import { serviceEditValues, publicServiceContent } from "../app/direct-service-content";
import { serviceEditFields, serviceEditGroups, sameAttendanceUnit, otherAttendanceUnit } from "../app/service-edit-fields";
import { ServiceDetail } from "../app/internal-portal";
import { CatalogPreviewProvider } from "../app/catalog-provider";
import type { CatalogSnapshot } from "./catalog-db";
import { collectionScheduleForService, readCollectionSchedule, hasCollectionSchedule } from "../app/collection-schedule-data";
import { editorFieldGroups } from "../app/admin/service-field-order";
import { CollectionScheduleEditor } from "../app/admin/collection-schedule-editor";
import { CollectionScheduleSection } from "../app/coleta-cronograma";
import { hasVacationTutorial, vacationServiceId, originalTutorialVideo, tutorialVideoFields, vacationTutorials } from "../app/service-tutorial";
import { municipalManualHref, municipalManuals } from "../app/municipal-manuals";
import { tutorialByteRange, tutorialContentType } from "./tutorial-video-data";
import { readFileSync } from "node:fs";

test("new services start unnamed and inactive with all common fields, unique ascending IDs and the shared template", () => {
  const initial = initialEditorSnapshot();
  const untouched = structuredClone(initial);
  const first = createEmptyService(initial);
  const second = createEmptyService(first.snapshot);
  assert.equal(Number(second.serviceId), Number(first.serviceId) + 1);
  assert.ok(Number(first.serviceId) > Math.max(...Object.keys(initial.rows).map(Number), ...initial.services.map((service) => service.sourceRow || 0)));
  const service = servicePage(first.snapshot, first.serviceId);
  assert.equal(service.title, "");
  assert.equal(service.inactive, true);
  assert.equal(service.slug, `servico-${first.serviceId}`);
  assert.equal(service.detailLayout, "rich");
  assert.equal(service.sourceRow, undefined);
  const defaults = { status: "Inativo", seiLink: "Não", attendanceUnitMode: sameAttendanceUnit };
  for (const [key, value] of Object.entries(serviceEditValues(service))) assert.equal(value, defaults[key as keyof typeof defaults] ?? "", key);
  assert.equal(first.report.created, 1);
  assert.equal(compareServiceContent(initial, first.snapshot).created, 1);
  assert.equal(editService(first.snapshot, first.serviceId, serviceEditValues(service)).report.changes.length, 0);
  assert.throws(() => editService(first.snapshot, first.serviceId, { status: "Ativo" }), /nome do serviço/);
  assert.throws(() => editService(first.snapshot, first.serviceId, { title: "  ", status: "Em manutenção" }), /nome do serviço/);
  const prepared = editService(first.snapshot, first.serviceId, { summary: "Descrição em preenchimento" });
  assert.equal(servicePage(prepared.snapshot, first.serviceId).title, "");
  const activated = editService(prepared.snapshot, first.serviceId, { title: "Atendimento novo", audience: "Cidadãos", category: "Taxas e Impostos", accessUrl: "https://example.invalid/iniciar", status: "Ativo", requiredDocuments: "RG\nCPF" });
  const html = page(activated.snapshot, first.serviceId);
  assert.ok(html.includes("Atendimento novo"));
  assert.ok(html.includes('href="https://example.invalid/iniciar"'));
  assert.match(html, /<li[^>]*>RG<\/li><li[^>]*>CPF<\/li>/);
  assert.equal(servicePage(activated.snapshot, first.serviceId).inactive, false);
  assert.deepEqual(servicePage(activated.snapshot, first.serviceId).audienceIds, ["cidadao"]);
  assert.deepEqual(initial, untouched);
  assert.deepEqual(activated.snapshot.rows, initial.rows);
});

test("deactivation and restoration retain newly registered services, content, routes and ascending IDs", () => {
  const created = createEmptyService(initialEditorSnapshot());
  const enabled = editService(created.snapshot, created.serviceId, { title: "Serviço preservado", summary: "Descrição original", status: "Ativo" });
  const before = serviceEditValues(servicePage(enabled.snapshot, created.serviceId));
  const hidden = editService(enabled.snapshot, created.serviceId, { status: "Inativo" });
  assert.equal(hidden.report.deactivated, 1);
  assert.equal(hidden.snapshot.services.length, enabled.snapshot.services.length);
  assert.equal(servicePage(hidden.snapshot, created.serviceId).slug, servicePage(enabled.snapshot, created.serviceId).slug);
  const restored = restoreServiceContent(hidden.snapshot, enabled.snapshot);
  assert.deepEqual(serviceEditValues(servicePage(restored, created.serviceId)), before);
  const older = restoreServiceContent(restored, initialEditorSnapshot());
  assert.equal(servicePage(older, created.serviceId).inactive, true);
  assert.equal(servicePage(older, created.serviceId).title, "Serviço preservado");
  assert.equal(Number(createEmptyService(older).serviceId), Number(created.serviceId) + 1);
});

test("cancelling an unsaved creation releases its ID and a reused ID keeps its own content during restoration", () => {
  const first = createEmptyService(initialEditorSnapshot(), "owner");
  const second = createEmptyService(first.snapshot, "other-owner");
  const untouched = structuredClone(second.snapshot);
  assert.throws(() => cancelServiceCreation(second.snapshot, first.serviceId, "other-owner"), /sua conta/);
  const cancelled = cancelServiceCreation(second.snapshot, first.serviceId, "owner");
  assert.ok(!cancelled.snapshot.services.some((service) => service.id === first.serviceId));
  assert.ok(cancelled.snapshot.services.some((service) => service.id === second.serviceId));
  assert.deepEqual(cancelled.snapshot.availableServiceIds, [first.serviceId]);
  assert.equal(cancelled.report.changes[0].kind, "cancelled");
  const replacement = createEmptyService(cancelled.snapshot, "owner");
  assert.equal(replacement.serviceId, first.serviceId);
  assert.notEqual(servicePage(replacement.snapshot, replacement.serviceId).registrationId, servicePage(first.snapshot, first.serviceId).registrationId);
  const saved = editService(replacement.snapshot, replacement.serviceId, { title: "Novo conteúdo", summary: "Conteúdo exclusivo do novo cadastro", status: "Ativo" });
  assert.equal(servicePage(saved.snapshot, replacement.serviceId).pendingCreationBy, undefined);
  assert.throws(() => cancelServiceCreation(saved.snapshot, replacement.serviceId, "owner"), /sua conta/);
  const restored = restoreServiceContent(saved.snapshot, first.snapshot);
  const record = servicePage(restored, replacement.serviceId);
  assert.equal(record.title, "Novo conteúdo");
  assert.equal(record.summary, "Conteúdo exclusivo do novo cadastro");
  assert.equal(record.inactive, true);
  const visible = publicServiceContent(servicePage(first.snapshot, first.serviceId));
  assert.equal(visible.pendingCreationBy, undefined);
  assert.equal(visible.registrationId, undefined);
  assert.deepEqual(second.snapshot, untouched);
});

test("collection-specific fields preserve all archived groups and only appear for the collection page", () => {
  const snapshot = initialEditorSnapshot();
  const service = snapshot.services.find(hasCollectionSchedule)!;
  const untouched = structuredClone(snapshot);
  const values = serviceEditValues(service);
  assert.deepEqual(readCollectionSchedule(values.collectionSchedule), collectionScheduleForService());
  assert.equal(editService(snapshot, service.id, values).report.changes.length, 0);
  for (const order of ["central", "bagov"] as const) {
    const common = editorFieldGroups(order).flatMap((group) => group.blocks.flatMap((block) => block.fields));
    assert.ok(!common.includes("collectionSchedule"));
    const special = editorFieldGroups(order, { collectionSchedule: true }).flatMap((group) => group.blocks.flatMap((block) => block.fields));
    assert.equal(special.filter((key) => key === "collectionSchedule").length, 1);
    assert.equal(special.filter((key) => key === "collectionIntroduction").length, 1);
    assert.equal(new Set(special).size, serviceEditFields.filter((field) => !("special" in field) || field.special === "collection").length);
  }
  const controls = renderToStaticMarkup(<CollectionScheduleEditor value={values.collectionSchedule} onChange={() => {}} />);
  assert.ok(controls.includes("Alto da Bela Vista"));
  assert.ok(controls.includes("Adicionar rota"));
  assert.ok(controls.includes("Adicionar dia e horário"));
  assert.ok(!controls.includes("sourceUrl"));
  assert.equal(renderToStaticMarkup(<CollectionScheduleSection service={service} />), renderToStaticMarkup(<CollectionScheduleSection service={servicePage(snapshot, service.id)} />));
  for (const other of snapshot.services.filter((entry) => !hasCollectionSchedule(entry))) {
    assert.equal(serviceEditValues(other).collectionSchedule, "");
    assert.throws(() => editService(snapshot, other.id, { collectionSchedule: values.collectionSchedule }), /não pertence/);
    assert.throws(() => editService(snapshot, other.id, { collectionIntroduction: "Injetado" }), /não pertence/);
  }
  assert.deepEqual(snapshot, untouched);
});
function servicePage(snapshot: CatalogSnapshot, id: string) { return snapshotServices(snapshot).find((entry) => entry.id === id)!; }

test("each vacation tutorial has its own editor, destination and publication history", () => {
  const initial = initialEditorSnapshot();
  const vacation = servicePage(initial, vacationServiceId);
  assert.equal(hasVacationTutorial(vacation), true);
  assert.equal(serviceEditValues(vacation).tutorialVideo, originalTutorialVideo);
  assert.equal(serviceEditValues(vacation).tutorialParceladasVideo, "ferias-parceladas");
  for (const order of ["central", "bagov"] as const) {
    const fields = (tutorial: boolean) => editorFieldGroups(order, { tutorial }).flatMap((group) => group.blocks.flatMap((block) => block.fields));
    for (const field of tutorialVideoFields) {
      assert.equal(fields(true).filter((key) => key === field).length, 1);
      assert.ok(!fields(false).includes(field));
    }
  }
  const vacationCards = municipalManuals.filter((manual) => manual.href.endsWith("/ferias-marcacao-e-alteracao"));
  assert.deepEqual(vacationCards.map(municipalManualHref), ["/servicos/ferias-marcacao-e-alteracao#tutorial", "/servicos/ferias-marcacao-e-alteracao#tutorial-ferias-parceladas"]);
  assert.deepEqual(vacationCards.map((manual) => manual.iconSrc), ["/municipal-manuals/sim.png", "/municipal-manuals/sim.png"]);
  const other = initial.services.find((service) => service.id !== vacationServiceId && !service.inactive)!;
  assert.throws(() => editService(initial, other.id, { tutorialVideo: originalTutorialVideo }), /não pertence/);
  assert.throws(() => editService(initial, other.id, { tutorialParceladasVideo: "ferias-parceladas" }), /não pertence/);
  assert.throws(() => editService(initial, vacation.id, { tutorialVideo: "https://example.invalid/video.mp4" }), /arquivo de vídeo/);
  const html = page(initial, vacation.id);
  assert.match(html, /id="o-que-e"[\s\S]+id="tutorial"[\s\S]+id="tutorial-ferias-parceladas"[\s\S]+id="quem-pode"/);
  assert.match(html, /<video[^>]*src="\/api\/service-tutorial\/original"[^>]*controls/);
  assert.match(html, /<video[^>]*src="\/api\/service-tutorial\/ferias-parceladas"[^>]*controls/);
  assert.doesNotMatch(page(initial, other.id), /id="tutorial(?:-ferias-parceladas)?"/);
  const uploaded = "f0d45883-c34d-4aa6-9538-c19f7ef09af9";
  const withVideo = editService(initial, vacation.id, { tutorialVideo: uploaded });
  assert.deepEqual(withVideo.affectedIds, [vacation.id]);
  assert.match(page(withVideo.snapshot, vacation.id), new RegExp(`/api/service-tutorial/${uploaded}`));
  const parceladasUpload = "33b17cfd-2a05-47b9-8d67-eebdd3c74c8c";
  const withBoth = editService(withVideo.snapshot, vacation.id, { tutorialParceladasVideo: parceladasUpload });
  const removed = editService(withBoth.snapshot, vacation.id, { tutorialVideo: "" });
  assert.doesNotMatch(page(removed.snapshot, vacation.id), /id="tutorial"|href="#tutorial"/);
  assert.match(page(removed.snapshot, vacation.id), new RegExp(`/api/service-tutorial/${parceladasUpload}`));
  const restored = serviceEditValues(servicePage(restoreServiceContent(removed.snapshot, withBoth.snapshot), vacation.id));
  assert.equal(restored.tutorialVideo, uploaded);
  assert.equal(restored.tutorialParceladasVideo, parceladasUpload);
  assert.equal(serviceEditValues(servicePage(restoreServiceContent(removed.snapshot, initial), vacation.id)).tutorialVideo, originalTutorialVideo);
  assert.deepEqual(compareServiceContent(initial, withBoth.snapshot).changes.map((change) => change.column), tutorialVideoFields.map((field) => vacationTutorials[field].title));
});

test("tutorial media accepts the supplied MP4 and supports seeking by byte ranges", () => {
  const bytes = readFileSync("public/tutoriais/ferias.mp4");
  assert.equal(tutorialContentType(bytes), "video/mp4");
  assert.equal(tutorialContentType(readFileSync("public/tutoriais/ferias-parceladas.mp4")), "video/mp4");
  assert.equal(tutorialContentType(Buffer.from("<html><body>not a video</body></html>")), undefined);
  assert.deepEqual(tutorialByteRange("bytes=20-", 100), { start: 20, end: 99, partial: true });
  assert.deepEqual(tutorialByteRange("bytes=-10", 100), { start: 90, end: 99, partial: true });
  assert.deepEqual(tutorialByteRange("bytes=40-300", 100), { start: 40, end: 99, partial: true });
  assert.equal(tutorialByteRange("bytes=100-", 100), null);
  assert.equal(tutorialByteRange("bytes=-0", 100), null);
});

test("collection routes, slots, instructions and ordering render in preview, survive edits and restore literally", () => {
  const initial = initialEditorSnapshot();
  const service = initial.services.find(hasCollectionSchedule)!;
  const before = serviceEditValues(service);
  const groups = readCollectionSchedule(before.collectionSchedule);
  groups[0].title = "Bairros revisados";
  groups[0].places[0].name = "  Bairro com espaços  ";
  groups[0].places[0].routes[0].name = "Rua revisada\nTrecho complementar";
  groups[0].places[0].routes[0].slots[0] = { day: "Segunda e terça", time: "às 08h" };
  groups[0].places[0].routes.push({ name: "Nova rota", slots: [{ day: "Sábado", time: "12:30" }] });
  groups[0].places.reverse();
  const text = JSON.stringify(groups);
  const result = editService(initial, service.id, { collectionSchedule: text, collectionIntroduction: "  Orientação específica\nNão publicar ao editar.  " });
  assert.ok(result.report.changes.some((change) => change.column?.includes("Cronograma de coleta · Grupo 1")));
  assert.ok(!result.report.changes.some((change) => change.after?.startsWith("[{")));
  const html = page(result.snapshot, service.id);
  for (const text of ["Bairros revisados", "Nova rota", "Segunda e terça", "às 08h", "  Orientação específica\nNão publicar ao editar.  "]) assert.ok(html.includes(text), text);
  assert.ok(html.includes("collection-schedule-place"));
  assert.deepEqual(result.snapshot.rows, initial.rows);
  assert.deepEqual(actions(html), actions(page(initial, service.id)));
  assert.deepEqual(initial.services.find(hasCollectionSchedule)!.directEdit, undefined);
  const again = editService(result.snapshot, service.id, { summary: "Outro conteúdo" });
  assert.equal(serviceEditValues(servicePage(again.snapshot, service.id)).collectionSchedule, text);
  const restored = restoreServiceContent(again.snapshot, initial);
  assert.deepEqual(serviceEditValues(servicePage(restored, service.id)), before);
  assert.deepEqual(collectionScheduleForService(servicePage(restored, service.id)), collectionScheduleForService());
  const empty = editService(initial, service.id, { collectionSchedule: "[]", collectionIntroduction: "" });
  assert.ok(!page(empty.snapshot, service.id).includes('class="collection-schedule-group"'));
  assert.ok(compareServiceContent(empty.snapshot, initial).changes.some((change) => change.column?.startsWith("Cronograma de coleta")));
});

test("special schedule validation rejects arbitrary properties, malformed collections and overlong content", () => {
  const initial = initialEditorSnapshot();
  const service = initial.services.find(hasCollectionSchedule)!;
  for (const value of ["", "{}", "null", '[{"id":"x","title":"Grupo","places":[],"html":"<script>"}]', '[{"id":"x","title":"Grupo","places":[{"name":"Bairro","routes":[{"name":"Rua","slots":[{"day":2,"time":"10:00"}]}]}]}]', JSON.stringify(Array.from({ length: 13 }, (_, i) => ({ id: `g-${i}`, title: "Grupo", places: [] }))), JSON.stringify([{ id: "x", title: "Grupo", places: [] }, { id: "x", title: "Outro", places: [] }])]) assert.throws(() => editService(initial, service.id, { collectionSchedule: value }));
});

function page(snapshot: CatalogSnapshot, id: string) {
  const services = snapshotServices(snapshot);
  const service = services.find((s) => s.id === id)!;
  return renderToStaticMarkup(<CatalogPreviewProvider services={services}><ServiceDetail slug={service.slug!} initialService={service} /></CatalogPreviewProvider>);
}
const actions = (html: string) => [...html.matchAll(/<a\b[^>]*class="service-(?:reference-notice|sei-guide)[^"]*"[\s\S]*?<\/a>/g)].map((m) => m[0]);

test("explicit attendance choice separates contacts, retains both sets on switches and restores every mirror", () => {
  const initial = initialEditorSnapshot();
  for (const original of [initial.services.find((s) => s.sourceRow === 22)!, initial.services.find((s) => s.slug === "isencao-de-iptu")!]) {
    const defaults = serviceEditValues(original);
    const before = structuredClone(initial);
    assert.equal(editService(initial, original.id, defaults).report.changes.length, 0);
    const patch = { attendanceUnitMode: otherAttendanceUnit, attendanceUnit: "  Balcão de atendimento\nMunicipal  ", address: "Rua do atendimento, 10", hours: "8h às 12h", attendancePhone: "(75) 3000-1111", attendanceWhatsapp: "(75) 99999-1111", attendanceEmail: "atendimento@example.invalid", department: "Unidade que analisa o pedido", phone: "(75) 3000-2222", email: "analise@example.invalid", responsibleAddress: "Rua da análise, 20", responsibleHours: "13h às 17h" };
    const separate = editService(initial, original.id, patch);
    for (const id of separate.affectedIds) {
      const html = page(separate.snapshot, id);
      for (const text of [patch.attendanceUnit, patch.address, patch.attendancePhone, patch.attendanceEmail, patch.department, patch.phone, patch.email, patch.responsibleAddress]) assert.ok(html.includes(text), `${id}: ${text}`);
      assert.equal((html.match(/<h2>Canais de acesso, contato e acompanhamento<\/h2>/g) || []).length, 1);
      assert.ok(html.includes('id="canais"'));
    }
    const merged = editService(separate.snapshot, original.id, { attendanceUnitMode: sameAttendanceUnit });
    const mergedHtml = page(merged.snapshot, original.id);
    assert.ok(!mergedHtml.includes('class="service-contact-section"'));
    assert.ok(mergedHtml.includes(patch.department));
    assert.ok(mergedHtml.includes(patch.phone));
    assert.ok(!mergedHtml.includes(patch.attendanceEmail));
    assert.ok(mergedHtml.includes('id="canais"'));
    const switchedBack = editService(merged.snapshot, original.id, { attendanceUnitMode: otherAttendanceUnit });
    const result = serviceEditValues(snapshotServices(switchedBack.snapshot).find((s) => s.id === original.id)!);
    for (const [key, value] of Object.entries(patch)) assert.equal(result[key as keyof typeof result], value, key);
    const restored = restoreServiceContent(switchedBack.snapshot, initial);
    assert.deepEqual(serviceEditValues(snapshotServices(restored).find((s) => s.id === original.id)!), defaults);
    assert.deepEqual(initial, before);
    assert.deepEqual(separate.snapshot.rows, initial.rows);
    assert.deepEqual(actions(page(initial, original.id)), actions(mergedHtml));
  }
  for (const value of ["Automático", "", "mesma", true]) assert.throws(() => validateServicePatch({ attendanceUnitMode: value }));
});

test("access link changes only the main start destinations, without an extra URL row or help changes", () => {
  const snapshot = initialEditorSnapshot();
  const selected = [snapshot.services.find((s) => s.slug === "parcelamento-de-debito-do-iptu")!, snapshot.services.find((s) => !s.workbookCells && s.slug && s.url)!];
  for (const service of selected) {
    const before = page(snapshot, service.id);
    const url = "https://example.invalid/novo-acesso";
    const result = editService(snapshot, service.id, { accessUrl: url });
    const html = page(result.snapshot, service.id);
    const startActions = actions(html).filter((a) => a.includes('class="service-reference-notice'));
    assert.ok(startActions.length > 0);
    if (service.slug === "parcelamento-de-debito-do-iptu") assert.equal(startActions.length, 2);
    for (const action of startActions) { assert.ok(action.includes(`href="${url}"`)); assert.ok(action.includes("INICIAR")); }
    assert.ok(!html.includes("Site / link de acesso"));
    assert.ok(!html.includes(`>${url}</a>`));
    assert.deepEqual(actions(html).filter((a) => a.includes('class="service-sei-guide')), actions(before).filter((a) => a.includes('class="service-sei-guide')));
  }
});

test("SEI choice controls process help in both templates and restores the original choice for all mirrors", () => {
  const initial = initialEditorSnapshot();
  const selected = [
    { service: initial.services.find((s) => s.sourceRow === 22)!, defaultChoice: "Sim" },
    { service: initial.services.find((s) => s.slug === "isencao-de-iptu")!, defaultChoice: "Sim" },
    { service: initial.services.find((s) => s.id === "ba-gov-transferencia-de-corpos")!, defaultChoice: "Não" },
  ];
  const help = (html: string) => actions(html).find((action) => action.includes('class="service-sei-guide"'));
  const start = (html: string) => actions(html).filter((action) => action.includes('class="service-reference-notice'));
  for (const { service, defaultChoice } of selected) {
    const choice = defaultChoice === "Sim" ? "Não" : "Sim";
    assert.equal(serviceEditValues(service).seiLink, defaultChoice);
    const result = editService(initial, service.id, { seiLink: choice });
    const [difference] = result.report.changes;
    assert.deepEqual([difference.column, difference.before, difference.after], ["O link é do SEI?", defaultChoice, choice]);
    const restored = restoreServiceContent(result.snapshot, initial);
    const replayed = restoreServiceContent(restored, result.snapshot);
    assert.equal(result.affectedIds.length, service.sourceRow === 22 ? 3 : 1);
    for (const id of result.affectedIds) {
      const before = page(initial, id), after = page(result.snapshot, id);
      assert.equal(Boolean(help(before)), defaultChoice === "Sim");
      assert.equal(Boolean(help(after)), choice === "Sim");
      assert.equal(help(page(restored, id)), help(before));
      assert.equal(help(page(replayed, id)), help(after));
      assert.deepEqual(start(after), start(before));
      assert.equal(serviceEditValues(servicePage(result.snapshot, id)).seiLink, choice);
    }
  }
  for (const value of ["", "Outros"]) assert.throws(() => validateServicePatch({ seiLink: value }), /opção válida/);
  assert.throws(() => validateServicePatch({ seiLink: true }), /Texto inválido/);
});

test("direct edits update every mirror, preserve archived cells and URLs and render the exact edited text", () => {
  const before = initialEditorSnapshot();
  const original = structuredClone(before);
  const selected = before.services.find((s) => s.sourceRow === 22)!;
  const result = editService(before, selected.id, { title: "Certidão revisada", summary: "  Texto literal\nCom pontuação!  ", requiredDocuments: "Documento novo", stage2Documents: "Documento complementar", cost: "" });
  assert.equal(result.report.updated, 1);
  assert.equal(result.report.changes.length, 5);
  assert.equal(result.affectedIds.length, 3);
  for (const service of snapshotServices(result.snapshot).filter((s) => s.sourceRow === 22)) {
    assert.equal(service.title, "Certidão revisada");
    assert.equal(service.summary, "  Texto literal\nCom pontuação!  ");
    assert.equal(service.slug, before.services.find((s) => s.id === service.id)!.slug);
    assert.deepEqual(actions(page(before, service.id)), actions(page(result.snapshot, service.id)));
  }
  assert.deepEqual(before, original);
  assert.deepEqual(result.snapshot.rows, before.rows);
  assert.equal(editService(result.snapshot, selected.id, { title: "Certidão revisada" }).report.changes.length, 0);
});

test("URLs, action text, identifiers, layout, styles and publication state cannot be submitted", () => {
  for (const key of ["url", "id", "slug", "destination", "requestSystem", "accessMode", "notice", "noticeAction", "requestLabel", "inactive", "directEdit", "layout", "style", "__proto__", "constructor"]) {
    assert.throws(() => validateServicePatch(JSON.parse(`{"${key}":"x"}`)), /fixo|editado/);
  }
  assert.throws(() => validateServicePatch({ title: "  " }), /nome/);
  assert.throws(() => validateServicePatch({ summary: { text: "x" } }), /Texto inválido/);
  assert.throws(() => validateServicePatch({ summary: "x".repeat(20001) }), /limite/);
});

test("editing attendance or clearing fields retains the page structure and protected start/help actions", () => {
  const before = initialEditorSnapshot();
  const service = before.services.find((s) => s.slug === "parcelamento-de-debito-do-iptu")!;
  const after = editService(before, service.id, { hours: "", department: "Outro setor", summary: "", phone: "", email: "", steps: "1. Primeira etapa.\n2. Segunda etapa." });
  assert.deepEqual(actions(page(before, service.id)), actions(page(after.snapshot, service.id)));
  const html = page(after.snapshot, service.id);
  assert.match(html, /Primeira etapa/);
  assert.match(html, /id="onde-quando"/);
  assert.match(html, /<em class="service-pending-information">\* Informações a serem adicionadas\.<\/em>/);
  assert.equal(snapshotServices(after.snapshot).find((s) => s.id === service.id)!.directEdit?.layout.mergeContact, true);
});

test("services without spreadsheet mirrors support literal editing and restoration without changing their actions", () => {
  const before = initialEditorSnapshot();
  const service = before.services.find((s) => !s.workbookCells && s.slug && s.url)!;
  const after = editService(before, service.id, { summary: "Texto com SEI e 1Doc preservado.", phone: "", email: "", additional: "Informação adicional do serviço." });
  const edited = snapshotServices(after.snapshot).find((s) => s.id === service.id)!;
  assert.equal(serviceEditValues(edited).summary, "Texto com SEI e 1Doc preservado.");
  assert.equal(serviceEditValues(edited).email, "");
  assert.deepEqual(actions(page(before, service.id)), actions(page(after.snapshot, service.id)));
  assert.equal(compareServiceContent(before, after.snapshot).updated, 1);
  assert.ok(page(after.snapshot, service.id).includes("Informação adicional do serviço."));
  const restored = restoreServiceContent(after.snapshot, before);
  assert.equal(compareServiceContent(before, restored).changes.length, 0);
  assert.deepEqual(actions(page(before, service.id)), actions(page(restored, service.id)));
});

test("clearing legacy content preserves its template and edited attendance and laws replace old text", () => {
  const before = initialEditorSnapshot();
  const selected = before.services.find((s) => s.id === "1doc-isencao-de-iptu")!;
  const oldHtml = page(before, selected.id);
  const result = editService(before, selected.id, { requiredDocuments: "", steps: "", additional: "Agendar o atendimento previamente.", legislation: "Legislação revisada", phone: "", email: "" });
  const html = page(result.snapshot, selected.id);
  assert.match(html, /Agendar o atendimento previamente/);
  assert.match(html, /Legislação revisada/);
  assert.ok(!html.includes("Lei nº 5.172/1966"));
  assert.deepEqual([...oldHtml.matchAll(/<section id="([^"]+)"/g)].map((m) => m[1]), [...html.matchAll(/<section id="([^"]+)"/g)].map((m) => m[1]));
  assert.deepEqual(actions(oldHtml), actions(html));
  const restored = restoreServiceContent(result.snapshot, before);
  assert.equal(compareServiceContent(before, restored).changes.length, 0);
  assert.match(page(restored, selected.id), /Lei nº 5.172\/1966/);
  assert.ok(!page(restored, selected.id).includes("Legislação revisada"));
});

test("new information fields are editable without turning text into HTML or modifying the help button", () => {
  const before = initialEditorSnapshot();
  const service = before.services.find((s) => s.workbookCells)!;
  const after = editService(before, service.id, { waitingTime: "10 minutos", priorities: "Orientação da unidade", legislation: "<script>alert(1)</script>", additional: "Dados complementares" });
  const html = page(after.snapshot, service.id);
  assert.ok(html.includes("10 minutos"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(!html.includes("<script>alert(1)</script>"));
  assert.deepEqual(actions(page(before, service.id)), actions(page(after.snapshot, service.id)));
  const restored = restoreServiceContent(after.snapshot, before);
  assert.equal(compareServiceContent(before, restored).changes.length, 0);
});

test("documents of stage two do not replace or duplicate existing stage-one documents", () => {
  const before = initialEditorSnapshot();
  const selected = before.services.find((s) => s.id === "1doc-isencao-de-iptu")!;
  const original = serviceEditValues(selected).requiredDocuments;
  const result = editService(before, selected.id, { stage2Documents: "Documento complementar revisado" });
  const service = snapshotServices(result.snapshot).find((s) => s.id === selected.id)!;
  assert.equal(serviceEditValues(service).requiredDocuments, original);
  assert.equal(serviceEditValues(service).stage2Documents, "Documento complementar revisado");
  assert.equal(service.documents?.includes("Documento complementar revisado"), false);
  const again = editService(result.snapshot, selected.id, { summary: "Uma outra informação." });
  assert.equal(serviceEditValues(snapshotServices(again.snapshot).find((s) => s.id === selected.id)!).requiredDocuments, original);
});

test("the editor mirrors all 34 PDF fields plus platform in six groups, with scoped stage labels", () => {
  const expected = ["NOME DO SERVIÇO", "NOME(S) POPULAR(ES)", "ÓRGÃO / SECRETARIA / SETOR", "CATEGORIA(S)", "PÚBLICO-ALVO / USUÁRIO", "CANAL DE PRESTAÇÃO", "STATUS DO SERVIÇO", "ÁREA RESPONSÁVEL", "RESPONSÁVEL PELO PREENCHIMENTO", "DESCRIÇÃO DETALHADA", "PREVISÃO DE ESPERA PARA ATENDIMENTO", "PRAZO MÁXIMO PARA CONCLUSÃO", "CUSTO / TAXA", "MODALIDADES DE ATENDIMENTO", "ENDEREÇO PRESENCIAL", "HORÁRIO DE ATENDIMENTO", "TELEFONE / WHATSAPP", "E-MAIL OFICIAL", "SITE / LINK DE ACESSO", "MECANISMOS DE CONSULTA E ACOMPANHAMENTO", "LINK ATUAL DO SERVIÇO NO BA.GOV", "REQUISITOS PARA SOLICITAR O SERVIÇO", "DESCRIÇÃO DA ETAPA", "DOCUMENTOS NECESSÁRIOS", "DESCRIÇÃO DA ETAPA", "DOCUMENTOS NECESSÁRIOS", "OUTRAS ETAPAS / INFORMAÇÕES ADICIONAIS", "BASE LEGAL", "PRIORIDADES DE ATENDIMENTO", "CANAL DA OUVIDORIA", "PROCEDIMENTOS PARA REGISTRO DE MANIFESTAÇÕES", "DATA DO PREENCHIMENTO / ATUALIZAÇÃO", "CONTATO DO RESPONSÁVEL", "OBSERVAÇÕES PARA A SIMP"];
  const additional = ["platform", "seiLink", "attendanceUnitMode", "attendanceUnit", "attendancePhone", "attendanceWhatsapp", "attendanceEmail", "responsibleAddress", "responsibleHours", "collectionIntroduction", "collectionSchedule", ...tutorialVideoFields];
  assert.deepEqual(serviceEditFields.filter((field) => !additional.includes(field.key)).map((field) => field.label.toLocaleUpperCase("pt-BR")), expected);
  assert.equal(serviceEditFields.find((field) => field.key === "platform")!.label, "Plataforma");
  assert.equal(serviceEditGroups.length, 6);
  assert.equal(new Set(serviceEditFields.map((field) => field.key)).size, expected.length + additional.length);
  for (const field of ["whereWhen", "extension", "optionalDocuments", "communication", "maximumTime", "contactMeans"]) assert.throws(() => validateServicePatch({ [field]: "novo valor" }));
});

test("platform edits update public contact cards and mirrors, preserve actions, and restore exactly", () => {
  const before = initialEditorSnapshot();
  const selected = [before.services.find((s) => s.sourceRow === 22)!, before.services.find((s) => !s.workbookCells && s.slug && s.url)!];
  for (const original of selected) {
    const platform = "  Canal revisado / SEI\nAtendimento digital.  ";
    const result = editService(before, original.id, { platform });
    assert.equal(result.report.changes.length, 1);
    assert.equal(result.report.changes[0].column, "Plataforma");
    assert.equal(result.report.changes[0].before, serviceEditValues(original).platform);
    assert.equal(result.report.changes[0].after, platform);
    for (const id of result.affectedIds) {
      const service = snapshotServices(result.snapshot).find((entry) => entry.id === id)!;
      assert.equal(serviceEditValues(service).platform, platform);
      assert.equal(service.destination, platform);
      if (service.workbookCells) assert.equal(service.workbookCells.Plataforma, platform);
      const html = page(result.snapshot, id);
      assert.ok(html.includes(platform));
      assert.deepEqual(actions(html), actions(page(before, id)));
      assert.equal(service.requestSystem, before.services.find((entry) => entry.id === id)!.requestSystem);
    }
    assert.deepEqual(result.snapshot.rows, before.rows);
    assert.equal(editService(result.snapshot, original.id, { platform }).report.changes.length, 0);
    const restored = restoreServiceContent(result.snapshot, before);
    assert.equal(serviceEditValues(snapshotServices(restored).find((entry) => entry.id === original.id)!).platform, serviceEditValues(original).platform);
    if (!original.workbookCells) assert.ok(!page(restored, original.id).includes("<span>Plataforma</span>"));
    assert.equal(compareServiceContent(before, restored).changes.length, 0);
    const empty = editService(result.snapshot, original.id, { platform: "" });
    assert.equal(serviceEditValues(snapshotServices(empty.snapshot).find((entry) => entry.id === original.id)!).platform, "");
    assert.match(page(empty.snapshot, original.id), /Plataforma[\s\S]*?Informações a serem adicionadas/);
  }
  assert.throws(() => validateServicePatch({ platform: "x".repeat(20001) }), /limite/);
  const script = editService(before, selected[0].id, { platform: "<script>alert(1)</script>" });
  assert.ok(page(script.snapshot, selected[0].id).includes("&lt;script&gt;"));
  assert.ok(!page(script.snapshot, selected[0].id).includes("<script>alert(1)</script>"));
});

test("audience and eligibility are public: audience labels the header and eligibility fills its own section", () => {
  const before = initialEditorSnapshot();
  const selected = before.services.find((s) => s.slug === "abastecimento-de-agua")!;
  const result = editService(before, selected.id, { audience: "Cidadãos, Empresas", eligibility: "Requisito confirmado para a solicitação." });
  const html = page(result.snapshot, selected.id);
  assert.match(html, /<small>Cidadãos, Empresas<\/small>/);
  assert.match(html, /<section id="quem-pode">[\s\S]*?Requisito confirmado para a solicitação\./);
});

test("audience selections update header and filter IDs in mirrors and independent records and restore", () => {
  const before = initialEditorSnapshot();
  const selected = [before.services.find((s) => s.sourceRow === 22)!, before.services.find((s) => !s.workbookCells && s.slug)!];
  for (const original of selected) {
    const result = editService(before, original.id, { audience: "Servidores, Órgãos Públicos e ONGs, Ouvidoria" });
    for (const id of result.affectedIds) {
      const service = snapshotServices(result.snapshot).find((s) => s.id === id)!;
      assert.deepEqual(service.audienceIds, ["servidor", "orgaos-publicos-ongs", "ouvidoria"]);
      assert.equal(service.audienceId, "servidor");
      assert.equal(service.category, before.services.find((s) => s.id === id)!.category);
      assert.equal(service.subject, before.services.find((s) => s.id === id)!.subject);
      assert.equal(serviceEditValues(service).audience, "Servidores, Órgãos Públicos e ONGs, Ouvidoria");
      assert.match(page(result.snapshot, id), /<small>Servidores, Órgãos Públicos e ONGs, Ouvidoria<\/small>/);
    }
    assert.deepEqual(result.snapshot.rows, before.rows);
    const restored = restoreServiceContent(result.snapshot, before);
    assert.equal(serviceEditValues(snapshotServices(restored).find((s) => s.id === original.id)!).audience, serviceEditValues(original).audience);
    const cleared = editService(result.snapshot, original.id, { audience: "" });
    assert.deepEqual(snapshotServices(cleared.snapshot).find((s) => s.id === original.id)!.audienceIds, []);
  }
  for (const audience of ["Público inventado", "Cidadãos, Empresas, Qualquer outro", "Cidadãos, Cidadãos", "Empresa inventada", "e"]) assert.throws(() => validateServicePatch({ audience }), /públicos/);
  assert.throws(() => validateServicePatch({ audience: ["cidadao"] }), /Texto inválido/);
});

test("access links change in every mirror and restore without changing button text, guides, page URLs or source rows", () => {
  const before = initialEditorSnapshot();
  const selected = before.services.find((s) => s.sourceRow === 22)!;
  const url = "https://www.ba.gov.br/servico/pm-amargosa/servico-revisado";
  const result = editService(before, selected.id, { accessUrl: url, baGovUrl: url });
  for (const service of snapshotServices(result.snapshot).filter((s) => s.sourceRow === 22)) {
    assert.equal(service.url, url);
    const updated = actions(page(result.snapshot, service.id)).map((html) => html.replaceAll(url, before.services.find((s) => s.id === service.id)!.url));
    assert.deepEqual(updated, actions(page(before, service.id)));
    assert.equal(service.slug, before.services.find((s) => s.id === service.id)!.slug);
  }
  assert.deepEqual(result.snapshot.rows, before.rows);
  const restored = restoreServiceContent(result.snapshot, before);
  assert.equal(snapshotServices(restored).find((s) => s.id === selected.id)!.url, selected.url);
  assert.equal(compareServiceContent(before, restored).changes.length, 0);
  for (const accessUrl of ["javascript:alert(1)", "data:text/html,x", "ftp://example.com", "https://a:b@example.com", " https://example.com", "https://example.com\nx"]) assert.throws(() => validateServicePatch({ accessUrl }), /endereço/);
  assert.throws(() => validateServicePatch({ baGovUrl: "https://example.com" }), /BA.GOV/);
});

test("inactive services remain editable and can be reactivated with their aliases and history", () => {
  const before = initialEditorSnapshot();
  const selected = before.services.find((s) => s.sourceRow === 22)!;
  const hidden = editService(before, selected.id, { status: "Inativo" });
  assert.equal(hidden.report.deactivated, 1);
  assert.ok(snapshotServices(hidden.snapshot).filter((s) => s.sourceRow === 22).every((s) => s.inactive));
  const maintained = editService(hidden.snapshot, selected.id, { status: "Em manutenção" });
  assert.equal(maintained.report.reactivated, 1);
  assert.ok(snapshotServices(maintained.snapshot).filter((s) => s.sourceRow === 22).every((s) => !s.inactive));
  const restored = restoreServiceContent(hidden.snapshot, before);
  assert.ok(snapshotServices(restored).filter((s) => s.sourceRow === 22).every((s) => !s.inactive));
  assert.deepEqual(hidden.snapshot.rows, before.rows);
  assert.throws(() => validateServicePatch({ status: "publicado" }), /opção válida/);
});

test("private filling controls are stored and compared but absent from public serialization and service HTML", () => {
  const before = initialEditorSnapshot();
  const selected = before.services.find((s) => s.sourceRow === 22)!;
  const secret = { filledBy: "Responsável interno de conferência", responsibleContact: "interno-conferencia@example.invalid", simpNotes: "Observação interna exclusiva", updatedDate: "31/12/2099" };
  const result = editService(before, selected.id, secret);
  const service = snapshotServices(result.snapshot).find((s) => s.id === selected.id)!;
  for (const [key, value] of Object.entries(secret)) {
    assert.equal(service.directEdit!.fields[key as keyof typeof secret], value);
    assert.ok(!JSON.stringify(publicServiceContent(service)).includes(value));
    assert.ok(!page(result.snapshot, selected.id).includes(value));
  }
  assert.equal(result.report.changes.length, 4);
});

test("new PDF answers use existing attendance cards and the drawer, never the PDF example answers", () => {
  const before = initialEditorSnapshot();
  const selected = before.services.find((s) => s.slug === "parcelamento-de-debito-do-iptu")!;
  const result = editService(before, selected.id, { hours: "Segundas, 10h às 12h.", address: "Endereço confirmado pela unidade", popularNames: "Parcelamento municipal", stage2Description: "Conferir a documentação e comunicar o resultado.", stage2Documents: "Comprovante complementar", procedures: "Registrar manifestação e guardar o protocolo.", deliveryChannel: "Híbrido", attendanceModes: "Presencial\nSite ou sistema" });
  const html = page(result.snapshot, selected.id);
  for (const value of ["Segundas, 10h às 12h.", "Endereço confirmado pela unidade", "Parcelamento municipal", "Conferir a documentação e comunicar o resultado.", "Comprovante complementar", "Registrar manifestação e guardar o protocolo."]) assert.ok(html.includes(value), value);
  assert.equal((html.match(/Segundas, 10h às 12h\./g) || []).length, 1);
  assert.deepEqual(actions(page(before, selected.id)), actions(html));
});

test("historical optional documents and drawer answers survive migration without obsolete writable fields", () => {
  const before = initialEditorSnapshot();
  const selected = before.services.find((s) => s.sourceRow === 22)!;
  const legacy = editService(before, selected.id, { summary: "Descrição histórica" }).snapshot;
  legacy.services = legacy.services.map((service) => service.sourceRow !== 22 ? service : { ...service, directEdit: { layout: service.directEdit!.layout, fields: { summary: "Descrição histórica", requiredDocuments: "Documento exigido", optionalDocuments: "Documento opcional antigo", communication: "Comunicação histórica", contactMeans: "Meio de contato histórico", maximumTime: "45 dias" } } });
  const changed = editService(legacy, selected.id, { summary: "Descrição atualizada" });
  const values = serviceEditValues(snapshotServices(changed.snapshot).find((s) => s.id === selected.id)!);
  assert.equal(values.requiredDocuments, "Documento exigido\nDocumento opcional antigo");
  assert.equal(values.stage2Documents, "");
  for (const text of ["Comunicação histórica", "Meio de contato histórico", "45 dias"]) assert.ok(values.additional.includes(text));
  assert.equal(compareServiceContent(legacy, changed.snapshot).changes.length, 1);
});

test("an inherited source number never couples an unlinked service to workbook mirrors", () => {
  const before = initialEditorSnapshot();
  const selected = before.services.find((s) => !s.workbookCells)!;
  before.services = before.services.map((s) => s.id === selected.id ? { ...s, sourceRow: 22 } : s);
  const result = editService(before, selected.id, { title: "Nome independente" });
  assert.deepEqual(result.affectedIds, [selected.id]);
  assert.equal(result.report.changes[0].sourceRow, undefined);
  for (const service of snapshotServices(result.snapshot).filter((s) => s.workbookCells && s.sourceRow === 22)) assert.notEqual(service.title, "Nome independente");
});

test("editing the PDF phone and hours does not leave stale duplicates in the attendance introduction", () => {
  const before = initialEditorSnapshot();
  const selected = before.services.find((s) => s.slug === "parcelamento-de-debito-do-iptu")!;
  const result = editService(before, selected.id, { phone: "(75) 99999-8888", hours: "Quintas, 9h às 11h." });
  const html = page(result.snapshot, selected.id);
  assert.ok(html.includes("(75) 99999-8888"));
  assert.ok(!html.includes("Telefone: (75) 3512-7811."));
  assert.equal((html.match(/Quintas, 9h às 11h\./g) || []).length, 1);
});
