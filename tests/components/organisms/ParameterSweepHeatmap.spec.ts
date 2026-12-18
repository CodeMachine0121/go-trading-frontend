import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ParameterSweepHeatmap from '~/components/organisms/ParameterSweepHeatmap.vue'
import { ParameterSweepAxis } from '~/domain/models/entities/parameter-sweep-axis'
import { ParameterSweepMatrix } from '~/domain/models/entities/parameter-sweep-matrix'
import {
  MOVING_AVERAGE_AXIS,
  STOP_LOSS_AXIS,
  failedCell,
  movingAverageByStopLossMatrix,
  splitCell,
  succeededCell,
} from '../../fixtures/parameter-sweep-matrix'

function mountHeatmap(matrix: ParameterSweepMatrix) {
  return mount(ParameterSweepHeatmap, { props: { matrix: matrix.toDomain().toDto() } })
}

function cellTexts(wrapper: ReturnType<typeof mountHeatmap>): string[][] {
  return wrapper.findAll('[data-testid="parameter-sweep-row"]')
    .map(row => row.findAll('[data-testid="parameter-sweep-cell"]').map(cell => cell.text()))
}

describe('ParameterSweepHeatmap 點開完成的掃描', () => {
  it('3 列 2 欄，列是均線週期、欄是止損距離，預設總報酬率', () => {
    const wrapper = mountHeatmap(movingAverageByStopLossMatrix())

    expect(wrapper.get('[data-testid="parameter-sweep-row-axis"]').text()).toBe('均線週期')
    expect(wrapper.get('[data-testid="parameter-sweep-column-axis"]').text()).toBe('止損距離')
    expect(wrapper.findAll('[data-testid="parameter-sweep-row-label"]').map(label => label.text())).toEqual(['10', '20', '30'])
    expect(wrapper.findAll('[data-testid="parameter-sweep-column-label"]').map(label => label.text())).toEqual(['1', '2'])
    expect((wrapper.get('[data-testid="parameter-sweep-metric-select"]').element as HTMLSelectElement).value).toBe('totalReturnRate')
    expect(cellTexts(wrapper)).toEqual([['+12.34%', '+5.00%'], ['-2.00%', '+8.00%'], ['+30.00%', '+10.00%']])
  })

  it('每格的深淺交給樣式，最淺的那一格是零', () => {
    const wrapper = mountHeatmap(movingAverageByStopLossMatrix())

    const lightest = wrapper.findAll('[data-testid="parameter-sweep-cell"]')[2]!
    expect(lightest.attributes('style')).toContain('--parameter-sweep-intensity: 0')
  })

  it('換成最大回撤：每格換成最大回撤', async () => {
    const wrapper = mountHeatmap(movingAverageByStopLossMatrix())

    await wrapper.get('[data-testid="parameter-sweep-metric-select"]').setValue('maximumDrawdown')

    expect(cellTexts(wrapper)[0]).toEqual(['5.00%', '10.00%'])
  })

  it('數字選單照語言說認得的名字，認不得的寫原名', () => {
    const matrix = new ParameterSweepMatrix([STOP_LOSS_AXIS], [
      succeededCell(['1'], { totalReturnRate: 0.1, sharpeRatio: 1.2 }),
    ])

    const options = mountHeatmap(matrix).get('[data-testid="parameter-sweep-metric-select"]').findAll('option')

    expect(options.map(option => option.text())).toEqual(['總報酬率', 'sharpeRatio'])
  })

  it('沒有「最佳」標記，也沒有哪一格被圈出來', () => {
    const wrapper = mountHeatmap(movingAverageByStopLossMatrix())
    const cells = wrapper.findAll('[data-testid="parameter-sweep-cell"]')

    expect(wrapper.text()).not.toContain('最佳')
    expect(new Set(cells.map(cell => cell.classes().join(' '))).size).toBe(1)
    expect(new Set(cells.map(cell => Object.keys(cell.attributes()).sort().join(','))).size).toBe(1)
  })
})

describe('ParameterSweepHeatmap 一軸一列', () => {
  it('只掃槓桿：一列 4 格，沒有列名', () => {
    const leverageAxis = new ParameterSweepAxis('leverage', '', '', ['2', '3', '5', '10'])
    const wrapper = mountHeatmap(new ParameterSweepMatrix([leverageAxis],
      leverageAxis.values.map(leverage => succeededCell([leverage], { totalReturnRate: Number(leverage) / 100 }))))

    expect(cellTexts(wrapper)).toHaveLength(1)
    expect(cellTexts(wrapper)[0]).toHaveLength(4)
    expect(wrapper.find('[data-testid="parameter-sweep-row-label"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="parameter-sweep-row-axis"]').exists()).toBe(false)
  })
})

describe('ParameterSweepHeatmap 調參段與驗證段', () => {
  const matrix = new ParameterSweepMatrix([STOP_LOSS_AXIS], [
    splitCell(['1'], { totalReturnRate: 0.1, tradeCount: 3 }, { totalReturnRate: -0.05 }),
    splitCell(['2'], { totalReturnRate: 0.2, tradeCount: 4 }, { totalReturnRate: 0.01 }),
  ])

  it('預設調參段，切到驗證段就讀驗證段', async () => {
    const wrapper = mountHeatmap(matrix)
    const segmentSelect = wrapper.get('[data-testid="parameter-sweep-segment-select"]')

    expect((segmentSelect.element as HTMLSelectElement).value).toBe('inSample')
    expect(segmentSelect.findAll('option').map(option => option.text())).toEqual(['調參段', '驗證段'])
    expect(cellTexts(wrapper)[0]).toEqual(['+10.00%', '+20.00%'])

    await segmentSelect.setValue('validation')

    expect(cellTexts(wrapper)[0]).toEqual(['-5.00%', '+1.00%'])
  })

  it('看著驗證段時換上一份沒有切分的矩陣：看它的整段', async () => {
    const wrapper = mountHeatmap(matrix)
    await wrapper.get('[data-testid="parameter-sweep-segment-select"]').setValue('validation')

    await wrapper.setProps({ matrix: new ParameterSweepMatrix([STOP_LOSS_AXIS], [
      succeededCell(['1'], { totalReturnRate: 0.3 }), succeededCell(['2'], { totalReturnRate: 0.4 }),
    ]).toDomain().toDto() })

    expect(cellTexts(wrapper)[0]).toEqual(['+30.00%', '+40.00%'])
  })

  it('選著的數字在另一段沒有時，換成那一段的預設數字', async () => {
    const wrapper = mountHeatmap(matrix)

    await wrapper.get('[data-testid="parameter-sweep-metric-select"]').setValue('tradeCount')
    expect(cellTexts(wrapper)[0]).toEqual(['3', '4'])

    await wrapper.get('[data-testid="parameter-sweep-segment-select"]').setValue('validation')

    expect(cellTexts(wrapper)[0]).toEqual(['-5.00%', '+1.00%'])
  })

  it('沒有驗證起點時沒有段落選單', () => {
    expect(mountHeatmap(movingAverageByStopLossMatrix()).find('[data-testid="parameter-sweep-segment-select"]').exists()).toBe(false)
  })
})

describe('ParameterSweepHeatmap 失敗的格子', () => {
  it('顯示「失敗」，滑過去看得到原因，不上色', () => {
    const wrapper = mountHeatmap(new ParameterSweepMatrix([MOVING_AVERAGE_AXIS, STOP_LOSS_AXIS], [
      succeededCell(['10', '1'], { totalReturnRate: 0.1 }),
      succeededCell(['10', '2'], { totalReturnRate: 0.2 }),
      failedCell(['20', '1'], '保證金不足'),
      failedCell(['20', '2'], '保證金不足'),
      succeededCell(['30', '1'], { totalReturnRate: 0.3 }),
      succeededCell(['30', '2'], { totalReturnRate: 0.4 }),
    ]))

    const failedCells = wrapper.findAll('[data-testid="parameter-sweep-row"]')[1]!.findAll('[data-testid="parameter-sweep-cell"]')
    expect(failedCells.map(cell => cell.text())).toEqual(['失敗', '失敗'])
    expect(failedCells.map(cell => cell.attributes('title'))).toEqual(['保證金不足', '保證金不足'])
    expect(failedCells.map(cell => cell.attributes('style'))).toEqual([undefined, undefined])
  })
})
