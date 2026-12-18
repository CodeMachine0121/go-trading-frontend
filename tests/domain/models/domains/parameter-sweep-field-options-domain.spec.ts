import { describe, expect, it } from 'vitest'
import { ParameterSweepFieldOptionsDomain } from '~/domain/models/domains/parameter-sweep-field-options-domain'
import { ParameterSweepScriptParameterDto } from '~/domain/models/dto/parameter-sweep-script-parameter-dto'
import { ParameterSweepFieldDomain } from '~/domain/models/domains/parameter-sweep-field-domain'
import { ParameterSweepAxisDto } from '~/domain/models/dto/parameter-sweep-axis-dto'
import type { ParameterSweepField } from '~/domain/models/vo/parameter-sweep-field-vo'

describe('ParameterSweepFieldOptionsDomain', () => {
  it.each([
    {
      name: '現貨策略腳本沒有槓桿與滑價',
      contract: false,
      parameters: [new ParameterSweepScriptParameterDto('均線週期')],
      labels: ['止損距離', '止盈距離', '進場成本率', '出場成本率', '均線週期'],
    },
    {
      name: '合約策略腳本多槓桿與滑點',
      contract: true,
      parameters: [],
      labels: ['止損距離', '止盈距離', '進場成本率', '出場成本率', '槓桿倍數', '滑點'],
    },
    {
      name: '交易策略的腳本參數寫明信號來源',
      contract: false,
      parameters: [new ParameterSweepScriptParameterDto('均線週期', '趨勢')],
      labels: ['止損距離', '止盈距離', '進場成本率', '出場成本率', '趨勢 · 均線週期'],
    },
  ])('$name', ({ contract, parameters, labels }) => {
    const options = new ParameterSweepFieldOptionsDomain(contract, parameters).toOptionDtos()

    expect(options.map(option => option.label.traditionalChinese)).toEqual(labels)
  })

  it('交易策略的參數帶著它的信號來源，選單上的每一項都分得開', () => {
    const options = new ParameterSweepFieldOptionsDomain(false, [
      new ParameterSweepScriptParameterDto('均線週期', '趨勢'),
      new ParameterSweepScriptParameterDto('均線週期', '動能'),
    ]).toOptionDtos()

    const parameterOptions = options.filter(option => option.field === 'strategyScriptParameter')
    expect(parameterOptions.map(option => option.signalSourceLabel)).toEqual(['趨勢', '動能'])
    expect(new Set(options.map(option => option.key)).size).toBe(options.length)
  })
})

describe('ParameterSweepFieldDomain 叫什麼', () => {
  it.each([
    { field: 'stopLossPercentage', name: '', source: '', zh: '止損距離', en: 'Stop-loss distance' },
    { field: 'strategyScriptParameter', name: '均線週期', source: '', zh: '均線週期', en: '均線週期' },
    { field: 'strategyScriptParameter', name: '均線週期', source: '趨勢', zh: '趨勢 · 均線週期', en: '趨勢 · 均線週期' },
    { field: 'fundingRate', name: '', source: '', zh: 'fundingRate', en: 'fundingRate' },
  ])('$field $name $source', ({ field, name, source, zh, en }) => {
    const label = new ParameterSweepFieldDomain(field, name, source).label()

    expect(label.traditionalChinese).toBe(zh)
    expect(label.english).toBe(en)
  })
})

describe('ParameterSweepFieldOptionsDomain 還掃得到的軸', () => {
  const axisOf = (field: ParameterSweepField, name = '', source = '') =>
    new ParameterSweepAxisDto(field, name, source, 'list', '', '', '', '1, 2')

  it.each([
    { name: '參數還在', axes: [axisOf('strategyScriptParameter', '均線週期', '趨勢')], kept: 1 },
    { name: '參數被刪了', axes: [axisOf('strategyScriptParameter', '門檻', '趨勢')], kept: 0 },
    { name: '信號來源改了名字', axes: [axisOf('strategyScriptParameter', '均線週期', '動能')], kept: 0 },
    { name: '現貨沒有槓桿', axes: [axisOf('leverage'), axisOf('stopLossPercentage')], kept: 1 },
  ])('$name', ({ axes, kept }) => {
    const offered = new ParameterSweepFieldOptionsDomain(false, [
      new ParameterSweepScriptParameterDto('均線週期', '趨勢'),
    ]).keepOffered(axes)

    expect(offered).toHaveLength(kept)
  })
})
