import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ParameterSweepFields from '~/components/molecules/ParameterSweepFields.vue'
import { ParameterSweepAxisDto } from '~/domain/models/dto/parameter-sweep-axis-dto'
import { ParameterSweepOverviewDto } from '~/domain/models/dto/parameter-sweep-overview-dto'
import { ParameterSweepScriptParameterDto } from '~/domain/models/dto/parameter-sweep-script-parameter-dto'
import { ParameterSweepFieldOptionsDomain } from '~/domain/models/domains/parameter-sweep-field-options-domain'

const OPTIONS = new ParameterSweepFieldOptionsDomain(false, [new ParameterSweepScriptParameterDto('均線週期')]).toOptionDtos()
const STOP_LOSS_AXIS = new ParameterSweepAxisDto('stopLossPercentage', '', '', 'list', '', '', '', '1, 2')
const MOVING_AVERAGE_AXIS = new ParameterSweepAxisDto('strategyScriptParameter', '均線週期', '', 'range', '10', '30', '10', '')

function mountFields(props: {
  axes?: readonly ParameterSweepAxisDto[]
  overview?: ParameterSweepOverviewDto
  axisErrors?: readonly (string | null)[]
  error?: string | null
} = {}) {
  return mount(ParameterSweepFields, {
    props: {
      modelValue: props.axes ?? [],
      options: OPTIONS,
      overview: props.overview ?? new ParameterSweepOverviewDto(null, true, []),
      axisErrors: props.axisErrors ?? [],
      error: props.error ?? null,
    },
  })
}

/** 最後一次交出去的那一份軸。 */
function emittedAxes(wrapper: ReturnType<typeof mountFields>): readonly ParameterSweepAxisDto[] {
  const emitted = wrapper.emitted('update:modelValue')!

  return emitted[emitted.length - 1]![0] as readonly ParameterSweepAxisDto[]
}

describe('ParameterSweepFields 加一軸', () => {
  it.each([
    { name: '還沒有軸：先挑第一個參數，寫法從範圍開始', axes: [], field: 'stopLossPercentage', mode: 'range' },
    { name: '止損距離已被掃：挑下一個還沒被掃的', axes: [STOP_LOSS_AXIS], field: 'takeProfitPercentage', mode: 'range' },
  ])('$name', async ({ axes, field, mode }) => {
    const wrapper = mountFields({ axes })

    await wrapper.get('[data-testid="parameter-sweep-add-axis-button"]').trigger('click')

    const added = emittedAxes(wrapper)
    expect(added).toHaveLength(axes.length + 1)
    expect(added[added.length - 1]!.field).toBe(field)
    expect(added[added.length - 1]!.mode).toBe(mode)
  })

  it.each([
    { canAddAxis: true, disabled: undefined },
    { canAddAxis: false, disabled: '' },
  ])('還能不能加一軸：$canAddAxis', ({ canAddAxis, disabled }) => {
    const wrapper = mountFields({ overview: new ParameterSweepOverviewDto(null, canAddAxis, []) })

    expect(wrapper.get('[data-testid="parameter-sweep-add-axis-button"]').attributes('disabled')).toBe(disabled)
  })
})

describe('ParameterSweepFields 共幾格', () => {
  it.each([
    { cellCount: 6, shown: '共 6 格' },
    { cellCount: null, shown: null },
  ])('$cellCount', ({ cellCount, shown }) => {
    const wrapper = mountFields({ overview: new ParameterSweepOverviewDto(cellCount, true, []) })

    const count = wrapper.find('[data-testid="parameter-sweep-cell-count"]')
    expect(count.exists() ? count.text() : null).toBe(shown)
  })
})

describe('ParameterSweepFields 填一軸', () => {
  it.each([
    { testId: 'parameter-sweep-from-input', value: '5', changed: { from: '5' } },
    { testId: 'parameter-sweep-to-input', value: '40', changed: { to: '40' } },
    { testId: 'parameter-sweep-step-input', value: '5', changed: { step: '5' } },
  ])('範圍的 $testId 交出原字串，其餘不變', async ({ testId, value, changed }) => {
    const wrapper = mountFields({ axes: [MOVING_AVERAGE_AXIS, STOP_LOSS_AXIS] })

    await wrapper.get(`[data-testid="${testId}"]`).setValue(value)

    const [first, second] = emittedAxes(wrapper)
    expect({ ...first }).toEqual({ ...MOVING_AVERAGE_AXIS, ...changed })
    expect({ ...second }).toEqual({ ...STOP_LOSS_AXIS })
  })

  it('列出的值交出原字串', async () => {
    const wrapper = mountFields({ axes: [STOP_LOSS_AXIS] })

    await wrapper.get('[data-testid="parameter-sweep-values-input"]').setValue('1, 2, 3')

    expect(emittedAxes(wrapper)[0]!.values).toBe('1, 2, 3')
  })

  it('換寫法：範圍換成列出', async () => {
    const wrapper = mountFields({ axes: [MOVING_AVERAGE_AXIS] })

    await wrapper.get('[data-testid="parameter-sweep-mode-select"]').setValue('list')

    expect(emittedAxes(wrapper)[0]!.mode).toBe('list')
  })

  it('換參數：換成策略腳本參數時連參數名一起換', async () => {
    const wrapper = mountFields({ axes: [STOP_LOSS_AXIS] })
    const parameterOption = OPTIONS.find(option => option.field === 'strategyScriptParameter')!

    await wrapper.get('[data-testid="parameter-sweep-field-select"]').setValue(parameterOption.key)

    const [axis] = emittedAxes(wrapper)
    expect(axis!.field).toBe('strategyScriptParameter')
    expect(axis!.strategyScriptParameterName).toBe('均線週期')
    expect(axis!.values).toBe('1, 2')
  })

  it('移除一軸', async () => {
    const wrapper = mountFields({ axes: [MOVING_AVERAGE_AXIS, STOP_LOSS_AXIS] })

    await wrapper.findAll('[data-testid="parameter-sweep-remove-axis-button"]')[0]!.trigger('click')

    expect(emittedAxes(wrapper)).toEqual([STOP_LOSS_AXIS])
  })
})

describe('ParameterSweepFields 說明標在哪裡', () => {
  it('那一軸的拒絕標在那一軸旁邊', () => {
    const wrapper = mountFields({ axes: [MOVING_AVERAGE_AXIS, STOP_LOSS_AXIS], axisErrors: [null, '兩軸不能是同一個參數'] })

    const axes = wrapper.findAll('[data-testid="parameter-sweep-axis"]')
    expect(axes[0]!.find('[data-testid="parameter-sweep-axis-error"]').exists()).toBe(false)
    expect(axes[1]!.get('[data-testid="parameter-sweep-axis-error"]').text()).toBe('兩軸不能是同一個參數')
  })

  it('整個區塊的拒絕標在區塊上', () => {
    const wrapper = mountFields({ error: '參數掃描最多兩軸' })

    expect(wrapper.get('[data-testid="parameter-sweep-error"]').text()).toBe('參數掃描最多兩軸')
  })
})

describe('ParameterSweepFields 掃著一個已經不在選單上的參數', () => {
  it('那一軸的參數選單沒有選著任何一項', () => {
    const wrapper = mountFields({ axes: [new ParameterSweepAxisDto('strategyScriptParameter', '已刪除的參數', '', 'list', '', '', '', '1')] })

    expect((wrapper.get('[data-testid="parameter-sweep-field-select"]').element as HTMLSelectElement).value).toBe('')
  })
})
