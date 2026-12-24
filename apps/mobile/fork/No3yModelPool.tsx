/** Ordered defaults in the project's Threads page. See .fork/customizations.yaml#fork-model-pool. */
import { environmentIdsKey } from "@t3tools/client-runtime/state/usage";
import { useAtomMount, useAtomValue } from "@effect/atom-react";
import ArrowUp01Icon from "@hugeicons/core-free-icons/ArrowUp01Icon";
import CheckmarkCircle02Icon from "@hugeicons/core-free-icons/CheckmarkCircle02Icon";
import XIcon from "@hugeicons/core-free-icons/XIcon";
import {
  readHostFolderFile,
  writeSprintFile,
} from "@t3tools/client-runtime/fork-host-folder-files";
import {
  threadModelCopy as copy,
  hasRepeatedThreadModel,
  parseSprintThreadModels,
  SPRINT_PLAN_FILE,
  withSprintThreadModel,
} from "@t3tools/client-runtime/fork-sprint-threads";
import { forkThreadEffort } from "@t3tools/client-runtime/fork-thread-effort";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { resolveProjectProviderInstanceEnabled } from "@t3tools/contracts/settings";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import {
  withoutPromptInjectedLevels,
  choosePoolModel,
  poolWindowLabel,
} from "@t3tools/shared/usageLimits";
import { formatModelSlugName } from "@t3tools/shared/model";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText as Text } from "../src/components/ui/AppText";
import * as Dialog from "../src/components/ui/Dialog";
import { limitsAutoRefreshSetAtom } from "../src/features/usage/usageLimitsRefresh";
import { ThreadSettingsPickerScreen } from "../src/features/threads/ThreadSettingsSheet";
import { buildModelOptions, groupByProvider } from "../src/lib/modelOptions";
import { useMessages } from "gt-react-native";
import { appAtomRegistry } from "../src/state/atom-registry";
import { useEnvironmentServerConfig } from "../src/state/entities";
import { projectEnvironment } from "../src/state/projects";
import { NO3Y_FONT, type FlatGlassPalette } from "./flatGlassTheme";
import { No3yCircleButton } from "./No3yControls";

const access = { registry: appAtomRegistry, projects: projectEnvironment };

export function No3yModelPool({
  host,
  cwd,
  palette,
  now,
  bottomInset,
  onClose,
}: {
  readonly host: EnvironmentThreadShell;
  readonly cwd: string;
  readonly palette: FlatGlassPalette;
  readonly now: number;
  readonly bottomInset: number;
  readonly onClose: () => void;
}) {
  const m = useMessages();
  const insets = useSafeAreaInsets();
  const { environmentId, projectId } = host;
  useAtomMount(limitsAutoRefreshSetAtom(environmentIdsKey([environmentId])));
  const config = useEnvironmentServerConfig(environmentId);
  const plan = useAtomValue(
    projectEnvironment.readFile({
      environmentId,
      input: { cwd, relativePath: SPRINT_PLAN_FILE, allowMissing: true },
    }),
  );
  const file = AsyncResult.getOrElse(plan, () => null);
  const [draft, setDraft] = useState<{
    original: readonly ModelSelection[];
    models: readonly ModelSelection[];
  } | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const stored = parseSprintThreadModels(file?.contents ?? "");
  const models = draft?.models ?? (stored.length ? stored : [host.modelSelection]);
  const update = (values: readonly ModelSelection[]) =>
    setDraft({ original: draft?.original ?? stored, models: values });
  const save = async () => {
    if (!draft || saving) return;
    setSaving(true);
    const folder = { environmentId, cwd };
    const fresh = await readHostFolderFile(access, folder, SPRINT_PLAN_FILE);
    if (fresh._tag === "Success" && !fresh.value.truncated) {
      if (
        JSON.stringify(parseSprintThreadModels(fresh.value.contents)) !==
        JSON.stringify(draft.original)
      ) {
        setDraft(null);
        setSaving(false);
        Dialog.alert(m(copy.saveError), m(copy.conflict));
        return;
      }
      if (
        await writeSprintFile(
          access,
          folder,
          SPRINT_PLAN_FILE,
          withSprintThreadModel(fresh.value.contents, models),
          { announce: true },
        )
      ) {
        onClose();
        return;
      }
    }
    setSaving(false);
    Dialog.alert(m(copy.saveError), m(copy.failed));
  };
  if (editing !== null) {
    const selected = models[editing] ?? null;
    const options = buildModelOptions(
      config
        ? {
            ...config,
            providers: config.providers.map((p) => ({
              ...p,
              models: withoutPromptInjectedLevels(p.models),
            })),
          }
        : null,
      selected,
      undefined,
      projectId,
    );
    const replace = (selection: ModelSelection) => {
      const edited = [...models];
      edited[editing] = selection;
      if (hasRepeatedThreadModel(edited)) {
        Dialog.alert(m(copy.duplicate));
        return;
      }
      update(edited);
    };
    return (
      <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: palette.stageBackground }}>
        <SafeAreaInsetsContext value={{ ...insets, top: 0, bottom: bottomInset }}>
          <ThreadSettingsPickerScreen
            modelOnly
            environmentId={environmentId}
            projectId={projectId}
            cwd={null}
            providerGroups={groupByProvider(options)}
            selectedModel={selected}
            prompt=""
            onPromptChange={() => {}}
            onSelectModel={(opt) => replace(opt.selection)}
            onUpdateOptionSelections={(options) => {
              if (selected) replace({ ...selected, options });
            }}
            runtimeMode={host.runtimeMode}
            onUpdateRuntimeMode={() => {}}
            onClose={() => setEditing(null)}
          />
        </SafeAreaInsetsContext>
      </View>
    );
  }
  const providers =
    config?.providers.filter((p) =>
      resolveProjectProviderInstanceEnabled(config.settings, projectId, p.instanceId),
    ) ?? [];
  const { entries, next } = choosePoolModel(models, providers, now);
  const meta = { ...NO3Y_FONT.regular, fontSize: 14, color: palette.metaInk };
  const title = { ...NO3Y_FONT.medium, fontSize: 16, color: palette.foreground };
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: palette.stageBackground,
        paddingTop: insets.top + 16,
        paddingHorizontal: 16,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <No3yCircleButton
          palette={palette}
          accessibilityLabel={m(copy.cancel)}
          icon={XIcon}
          onPress={onClose}
          disabled={saving}
        />
        <Text accessibilityRole="header" style={{ ...title, flex: 1, textAlign: "center" }}>
          {m(copy.models)}
        </Text>
        <No3yCircleButton
          palette={palette}
          accessibilityLabel={m(copy.save)}
          icon={CheckmarkCircle02Icon}
          disabled={!draft || saving}
          onPress={() => void save()}
        />
      </View>
      <ScrollView
        contentContainerStyle={{ gap: 18, paddingTop: 18, paddingBottom: bottomInset + 18 }}
      >
        {file === null || file.truncated ? (
          <Text style={meta}>
            {AsyncResult.isFailure(plan) || file?.truncated ? m(copy.readError) : m(copy.loading)}
          </Text>
        ) : (
          <>
            <Text style={meta}>{m(copy.rule)}</Text>
            {entries.map(({ selection, usage }, index) => {
              const provider = providers.find((p) => p.instanceId === selection.instanceId);
              const effort = forkThreadEffort(selection, provider);
              const info =
                usage.status === "known"
                  ? usage.windows.map(poolWindowLabel).join(" · ")
                  : usage.status === "unavailable"
                    ? m(copy.unavailable)
                    : m(copy.unknown);
              return (
                <View
                  key={JSON.stringify([selection.instanceId, selection.model])}
                  style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
                >
                  <Pressable
                    accessibilityRole="button"
                    disabled={saving}
                    onPress={() => setEditing(index)}
                    style={{ flex: 1, gap: 4, paddingVertical: 6 }}
                  >
                    <Text style={title}>
                      {formatModelSlugName(selection.model)} <Text style={meta}>{effort}</Text>
                    </Text>
                    <Text style={meta}>
                      {[
                        provider?.displayName ?? selection.instanceId,
                        info,
                        models.slice(0, index).some((m) => m.instanceId === selection.instanceId)
                          ? m(copy.shared)
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Text>
                  </Pressable>
                  {models.length > 1 && next?.selection === selection ? (
                    <Text style={meta}>{m(copy.next)}</Text>
                  ) : null}
                  {index > 0 ? (
                    <No3yCircleButton
                      palette={palette}
                      accessibilityLabel={m(copy.move)}
                      icon={ArrowUp01Icon}
                      disabled={saving}
                      onPress={() => {
                        const reordered = [...models];
                        reordered.splice(index, 1);
                        reordered.splice(index - 1, 0, selection);
                        update(reordered);
                      }}
                    />
                  ) : null}
                  {models.length > 1 ? (
                    <No3yCircleButton
                      palette={palette}
                      accessibilityLabel={m(copy.remove)}
                      icon={XIcon}
                      disabled={saving}
                      onPress={() => update(models.filter((_, i) => i !== index))}
                    />
                  ) : null}
                </View>
              );
            })}
            {models.length < 3 ? (
              <Pressable
                accessibilityRole="button"
                disabled={saving}
                onPress={() => setEditing(models.length)}
                style={{ paddingVertical: 12 }}
              >
                <Text style={title}>{m(copy.add)}</Text>
              </Pressable>
            ) : null}
            {models.length > 1 && !next ? <Text style={meta}>{m(copy.ask)}</Text> : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}
