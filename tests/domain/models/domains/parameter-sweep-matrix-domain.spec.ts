import { describe, expect, it } from 'vitest'
import { ParameterSweepAxis } from '~/domain/models/entities/parameter-sweep-axis'
import { ParameterSweepMatrix } from '~/domain/models/entities/parameter-sweep-matrix'
import type { ParameterSweepHeatmapDto } from '~/domain/models/dto/parameter-sweep-heatmap-dto'
import type { ParameterSweepSegmentDto } from '~/domain/models/dto/parameter-sweep-matrix-dto'
import {
  MOVING_AVERAGE_AXIS,
  STOP_LOSS_AXIS,
  failedCell,
  movingAverageByStopLossMatrix,
  splitCell,
  succeededCell,
} from '../../../fixtures/parameter-sweep-matrix'

function heatmapOf(segment: ParameterSweepSegmentDto, metricKey: string): ParameterSweepHeatmapDto {
  const heatmap = segment.heatmaps.find(candidate => candidate.metric.key === metricKey)
  if (heatmap === undefined) {
    throw new Error(`no heatmap for ${metricKey}`)
  }

  return heatmap
}

function onlySegment(matrix: ParameterSweepMatrix): ParameterSweepSegmentDto {
  const [segment] = matrix.toDomain().toDto().segments

  return segment!
}

describe('ParameterSweepMatrixDomain 點開完成的掃描', () => {
  it('均線週期 3 × 止損距離 2：3 列 2 欄，列是均線週期、欄是止損距離', () => {
    const heatmap = heatmapOf(onlySegment(movingAverageByStopLossMatrix()), 'totalReturnRate')

    expect(heatmap.rows.map(row => row.length)).toEqual([2, 2, 2])
    expect(heatmap.rowLabels).toEqual(['10', '20', '30'])
    expect(heatmap.columnLabels).toEqual(['1', '2'])
    expect(heatmap.rowAxisLabel?.traditionalChinese).toBe('均線週期')
    expect(heatmap.columnAxisLabel.traditionalChinese).toBe('止損距離')
  })

  it('預設顯示總報酬率，每格寫出數字', () => {
    const segment = onlySegment(movingAverageByStopLossMatrix())

    expect(segment.defaultMetricKey).toBe('totalReturnRate')
    expect(heatmapOf(segment, 'totalReturnRate').rows.map(row => row.map(cell => cell.text))).toEqual([
      ['+12.34%', '+5.00%'], ['-2.00%', '+8.00%'], ['+30.00%', '+10.00%'],
    ])
  })

  it('換成最大回撤：每格換成回撤，深淺依回撤最小到最大', () => {
    const heatmap = heatmapOf(onlySegment(movingAverageByStopLossMatrix()), 'maximumDrawdown')

    expect(heatmap.rows[0]!.map(cell => cell.text)).toEqual(['5.00%', '10.00%'])
    expect(heatmap.rows[0]![0]!.intensity).toBe(0)
    expect(heatmap.rows[2]![1]!.intensity).toBe(1)
    expect(heatmap.rows[1]![0]!.intensity).toBeCloseTo(0.6)
  })

  it('總報酬率的深淺依報酬率：最小那一格 0、最大那一格 1', () => {
    const heatmap = heatmapOf(onlySegment(movingAverageByStopLossMatrix()), 'totalReturnRate')

    expect(heatmap.rows[1]![0]!.intensity).toBe(0)
    expect(heatmap.rows[2]![0]!.intensity).toBe(1)
  })
})

describe('ParameterSweepMatrixDomain 一軸一列', () => {
  it('只掃槓桿 2、3、5、10：一列 4 格，沒有列的軸', () => {
    const leverageAxis = new ParameterSweepAxis('leverage', '', '', ['2', '3', '5', '10'])
    const matrix = new ParameterSweepMatrix([leverageAxis],
      leverageAxis.values.map((leverage, index) => succeededCell([leverage], { totalReturnRate: index / 10 })))

    const heatmap = heatmapOf(onlySegment(matrix), 'totalReturnRate')

    expect(heatmap.rows.map(row => row.length)).toEqual([4])
    expect(heatmap.columnLabels).toEqual(['2', '3', '5', '10'])
    expect(heatmap.columnAxisLabel.traditionalChinese).toBe('槓桿倍數')
    expect(heatmap.rowAxisLabel).toBeNull()
    expect(heatmap.rowLabels).toEqual([])
  })
})

describe('ParameterSweepMatrixDomain 調參段與驗證段', () => {
  const matrix = new ParameterSweepMatrix([STOP_LOSS_AXIS], [
    splitCell(['1'], { totalReturnRate: 0.1 }, { totalReturnRate: -0.05 }),
    splitCell(['2'], { totalReturnRate: 0.2 }, { totalReturnRate: 0.01 }),
  ])

  it('有驗證起點：可以切調參段與驗證段，調參段在前（預設）', () => {
    expect(matrix.toDomain().toDto().segments.map(segment => segment.segment)).toEqual(['inSample', 'validation'])
  })

  it.each([
    { segment: 'inSample', expected: ['+10.00%', '+20.00%'] },
    { segment: 'validation', expected: ['-5.00%', '+1.00%'] },
  ] as const)('$segment 讀那一段的成績單', ({ segment, expected }) => {
    const found = matrix.toDomain().toDto().segments.find(candidate => candidate.segment === segment)!

    expect(heatmapOf(found, 'totalReturnRate').rows[0]!.map(cell => cell.text)).toEqual(expected)
  })

  it('沒有驗證起點：只有整段，讀 summary', () => {
    expect(movingAverageByStopLossMatrix().toDomain().segmentOptions()).toEqual(['whole'])
  })
})

describe('ParameterSweepMatrixDomain 失敗的格子', () => {
  const matrix = new ParameterSweepMatrix([MOVING_AVERAGE_AXIS, STOP_LOSS_AXIS], [
    succeededCell(['10', '1'], { totalReturnRate: 0.1 }),
    succeededCell(['10', '2'], { totalReturnRate: 0.3 }),
    failedCell(['20', '1'], '保證金不足'),
    failedCell(['20', '2'], '保證金不足'),
    succeededCell(['30', '1'], { totalReturnRate: 0.2 }),
    succeededCell(['30', '2'], { totalReturnRate: 0.2 }),
  ])

  it('那兩格帶著失敗原因、不上色', () => {
    const failedRow = heatmapOf(onlySegment(matrix), 'totalReturnRate').rows[1]!

    expect(failedRow.map(cell => cell.failureReason)).toEqual(['保證金不足', '保證金不足'])
    expect(failedRow.map(cell => cell.intensity)).toEqual([null, null])
  })

  it('深淺只依其他格計算', () => {
    const heatmap = heatmapOf(onlySegment(matrix), 'totalReturnRate')

    expect(heatmap.rows[0]!.map(cell => cell.intensity)).toEqual([0, 1])
    expect(heatmap.rows[2]![0]!.intensity).toBeCloseTo(0.5)
  })

  it('每一格都失敗時仍有一張圖，每一格寫著失敗原因', () => {
    const allFailed = new ParameterSweepMatrix([STOP_LOSS_AXIS],
      [failedCell(['1'], '資料不足'), failedCell(['2'], '資料不足')])

    const segment = onlySegment(allFailed)

    expect(segment.heatmaps).toHaveLength(1)
    expect(segment.heatmaps[0]!.rows[0]!.map(cell => cell.failureReason)).toEqual(['資料不足', '資料不足'])
  })
})

describe('ParameterSweepMatrixDomain 數字選單', () => {
  it('成績單多一個沒有翻譯的數字：多一項，名字是它原本的名字；認得的照語言說', () => {
    const matrix = new ParameterSweepMatrix([STOP_LOSS_AXIS], [
      succeededCell(['1'], { totalReturnRate: 0.1, sharpeRatio: 1.2 }),
      succeededCell(['2'], { totalReturnRate: 0.2, sharpeRatio: 0.8 }),
    ])

    const options = matrix.toDomain().metricOptions('whole')

    expect(options.map(option => option.key)).toEqual(['totalReturnRate', 'sharpeRatio'])
    expect(options.map(option => option.label.traditionalChinese)).toEqual(['總報酬率', 'sharpeRatio'])
    expect(options.map(option => option.label.english)).toEqual(['Total return', 'sharpeRatio'])
  })

  it('選項是各格欄位的聯集，依出現順序', () => {
    const matrix = new ParameterSweepMatrix([STOP_LOSS_AXIS], [
      succeededCell(['1'], { tradeCount: 3 }),
      succeededCell(['2'], { tradeCount: 4, liquidationExitCount: 1 }),
    ])

    expect(matrix.toDomain().metricOptions('whole').map(option => option.key)).toEqual(['tradeCount', 'liquidationExitCount'])
  })

  it('沒有總報酬率時預設第一個數字', () => {
    const matrix = new ParameterSweepMatrix([STOP_LOSS_AXIS], [succeededCell(['1'], { tradeCount: 3 })])

    expect(onlySegment(matrix).defaultMetricKey).toBe('tradeCount')
  })
})

describe('ParameterSweepMatrixDomain 數字全部相同', () => {
  it('每格同一個最淺色，沒有算不出來的深淺', () => {
    const heatmap = heatmapOf(onlySegment(movingAverageByStopLossMatrix([0.1, 0.1, 0.1, 0.1, 0.1, 0.1])), 'totalReturnRate')

    expect(heatmap.rows.flat().map(cell => cell.intensity)).toEqual([0, 0, 0, 0, 0, 0])
  })
})

describe('ParameterSweepMatrixDomain 每格寫出來的樣子', () => {
  it.each([
    { name: '金額字串寫到兩位小數', key: 'finalEquity', value: '10219.2847', text: '10219.28', intensity: 0 },
    { name: '整數照寫', key: 'tradeCount', value: 12, text: '12', intensity: 0 },
    { name: '一般小數寫到兩位', key: 'profitFactor', value: 1.456, text: '1.46', intensity: 0 },
    { name: '勝率寫成一位小數的百分比', key: 'winRate', value: 0.5, text: '50.0%', intensity: 0 },
    { name: '報酬率是零時不帶正號', key: 'totalReturnRate', value: 0, text: '0.00%', intensity: 0 },
    { name: '沒有數字寫一槓、不上色', key: 'winRate', value: null, text: '—', intensity: null },
    { name: '不是數字的字串照寫、不上色', key: 'note', value: 'n/a', text: 'n/a', intensity: null },
  ])('$name', ({ key, value, text, intensity }) => {
    const matrix = new ParameterSweepMatrix([STOP_LOSS_AXIS], [succeededCell(['1'], { [key]: value })])

    const cell = heatmapOf(onlySegment(matrix), key).rows[0]![0]!

    expect(cell.text).toBe(text)
    expect(cell.intensity).toBe(intensity)
    expect(cell.failureReason).toBeNull()
  })
})
