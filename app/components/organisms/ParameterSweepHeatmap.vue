<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import AppSelect from '~/components/atoms/AppSelect.vue'
import type { ParameterSweepMatrixDto, ParameterSweepSegment } from '~/domain/models/dto/parameter-sweep-matrix-dto'

// 有機體：一次參數掃描的熱度圖——上面挑數字與段落，下面一張表。
//
// 每一張圖都已經由領域算好：每格寫什麼、底色多深、哪一格失敗了。這裡只是挑一張畫出來。
// 不標最佳、不圈區域：判斷留給看的人。
const { matrix } = defineProps<{
  matrix: ParameterSweepMatrixDto
}>()

const { t } = useI18n()
const { localize } = useLocalizedText()

const segmentKey = ref<ParameterSweepSegment>(matrix.segments[0]!.segment)
const metricKey = ref<string | null>(null)

// 選著的那一段在換上來的矩陣裡沒有時（有切分換成沒切分），看它的第一段。
const segment = computed(() => matrix.segments.find(candidate => candidate.segment === segmentKey.value)
  ?? matrix.segments[0]!)

/** 選著的數字在這一段沒有時（換了段落），看這一段的預設數字。 */
const heatmap = computed(() => segment.value.heatmaps.find(candidate => candidate.metric.key === metricKey.value)
  ?? segment.value.heatmaps.find(candidate => candidate.metric.key === segment.value.defaultMetricKey)!)

const SEGMENT_LABELS = computed<Record<ParameterSweepSegment, string>>(() => ({
  whole: t('backtest.parameterSweep.segments.whole'),
  inSample: t('backtest.parameterSweep.segments.inSample'),
  validation: t('backtest.parameterSweep.segments.validation'),
}))
</script>

<template>
  <section
    class="parameter-sweep-heatmap"
    data-testid="parameter-sweep-heatmap"
  >
    <div class="parameter-sweep-heatmap__controls">
      <label class="parameter-sweep-heatmap__control">
        <span>{{ t('backtest.parameterSweep.metric') }}</span>
        <AppSelect
          :model-value="heatmap.metric.key"
          data-testid="parameter-sweep-metric-select"
          @update:model-value="metricKey = $event"
        >
          <option
            v-for="candidate in segment.heatmaps"
            :key="candidate.metric.key"
            :value="candidate.metric.key"
          >
            {{ localize(candidate.metric.label) }}
          </option>
        </AppSelect>
      </label>

      <label
        v-if="matrix.segments.length > 1"
        class="parameter-sweep-heatmap__control"
      >
        <span>{{ t('backtest.parameterSweep.segment') }}</span>
        <AppSelect
          :model-value="segmentKey"
          data-testid="parameter-sweep-segment-select"
          @update:model-value="segmentKey = $event as ParameterSweepSegment"
        >
          <option
            v-for="candidate in matrix.segments"
            :key="candidate.segment"
            :value="candidate.segment"
          >
            {{ SEGMENT_LABELS[candidate.segment] }}
          </option>
        </AppSelect>
      </label>
    </div>

    <!-- 格子多的時候表格比對話框寬：只捲這一塊，標題與選單留在原地。 -->
    <div class="parameter-sweep-heatmap__scroller">
      <table class="parameter-sweep-heatmap__table">
        <thead>
          <tr>
            <th
              v-if="heatmap.rowAxisLabel !== null"
              scope="col"
              class="parameter-sweep-heatmap__corner"
              data-testid="parameter-sweep-row-axis"
            >
              {{ localize(heatmap.rowAxisLabel) }}
            </th>
            <th
              :colspan="heatmap.columnLabels.length"
              scope="colgroup"
              class="parameter-sweep-heatmap__axis"
              data-testid="parameter-sweep-column-axis"
            >
              {{ localize(heatmap.columnAxisLabel) }}
            </th>
          </tr>
          <tr>
            <td v-if="heatmap.rowAxisLabel !== null" />
            <th
              v-for="columnLabel in heatmap.columnLabels"
              :key="columnLabel"
              scope="col"
              class="parameter-sweep-heatmap__label"
              data-testid="parameter-sweep-column-label"
            >
              {{ columnLabel }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(row, rowIndex) in heatmap.rows"
            :key="rowIndex"
            data-testid="parameter-sweep-row"
          >
            <th
              v-if="heatmap.rowAxisLabel !== null"
              scope="row"
              class="parameter-sweep-heatmap__label"
              data-testid="parameter-sweep-row-label"
            >
              {{ heatmap.rowLabels[rowIndex] }}
            </th>
            <td
              v-for="(cell, columnIndex) in row"
              :key="columnIndex"
              class="parameter-sweep-heatmap__cell"
              :class="{
                'parameter-sweep-heatmap__cell--shaded': cell.intensity !== null,
                'parameter-sweep-heatmap__cell--failed': cell.failureReason !== null,
              }"
              :style="cell.intensity === null ? undefined : { '--parameter-sweep-intensity': cell.intensity }"
              :title="cell.failureReason ?? undefined"
              data-testid="parameter-sweep-cell"
            >
              {{ cell.failureReason === null ? cell.text : t('backtest.parameterSweep.failed') }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped lang="scss">
.parameter-sweep-heatmap {
  display: flex;
  flex-direction: column;
  gap: spacing('sm');

  &__controls {
    display: flex;
    flex-wrap: wrap;
    gap: spacing('sm');
  }

  &__control {
    display: flex;
    flex-direction: column;
    gap: spacing('3xs');
    min-width: 10rem;
    color: color('text-muted');
    font-size: font-size('2xs');
  }

  &__scroller {
    overflow-x: auto;
  }

  &__table {
    border-collapse: collapse;
    font-size: font-size('sm');

    @include numeric;
  }

  &__corner,
  &__axis {
    padding: spacing('2xs') spacing('xs');
    color: color('text-muted');
    font-size: font-size('2xs');
    font-weight: font-weight('regular');
    text-align: left;
  }

  &__label {
    padding: spacing('2xs') spacing('xs');
    color: color('text-muted');
    font-weight: font-weight('regular');
    text-align: right;
  }

  &__cell {
    border: 1px solid color('border');
    padding: spacing('2xs') spacing('xs');
    text-align: right;
    white-space: nowrap;

    // 單一色階：最小值是面板本身的顏色，越大越接近強調色。不分好壞方向——那是看的人的判斷。
    &--shaded {
      background-color: color-mix(in srgb, color('primary') calc(var(--parameter-sweep-intensity) * 60%), color('surface'));
    }

    &--failed {
      color: color('text-faint');
      cursor: help;
    }
  }
}
</style>
