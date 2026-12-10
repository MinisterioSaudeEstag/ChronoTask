'use client';

import React, { useState, useMemo } from "react";
import { supabase } from "@/lib/supabaseClient";
import { Button } from "@/components/ui/button";
import {
  FileSpreadsheet,
  Calendar,
  Loader2,
  Download,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Clock,
  AlertCircle,
  Layers,
  TrendingUp
} from "lucide-react";
import * as XLSX from "xlsx";
import { useAuth } from "@/lib/authContext";

function normalizarTexto(texto = "") {
  return texto
    .toString()
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function categorizarProduto(descricao) {
  const t = normalizarTexto(descricao);
  if (t.includes("inteligencia artificial") || t.includes("painel")) {
    return "Automação, Painéis & IA";
  }
  if (t.includes("transferegov")) {
    return "Operacionalização TransfereGov";
  }
  if (t.includes("parecer")) {
    return "Parecer (Físico-Financeiro / Técnico)";
  }
  if (t.includes("relatorio")) {
    return "Relatório de Acompanhamento / Físico-Financeiro";
  }
  if (t.includes("aceite") || t.includes("licitacao")) {
    return "Análise de Aceite de Licitação";
  }
  if (
    t.includes("prorrogacao") ||
    t.includes("vigencia") ||
    t.includes("plamo") ||
    t.includes("plano de trabalho")
  ) {
    return "Prorrogação de Vigência / Ajuste de Plano";
  }
  if (t.includes("dou")) {
    return "Publicação no DOU";
  }
  if (t.includes("petrvs")) {
    return "Atualização do PETRVS";
  }
  if (t.includes("tce") || t.includes("tomada de contas")) {
    return "Tomada de Contas Especial (TCE)";
  }
  return "Outras Demandas Admin./Financeiras";
}

function formatarStatusLabel(status) {
  const mapa = {
    concluida: "Concluídas",
    em_andamento: "Em Andamento",
    nao_iniciado: "Não Iniciadas",
    atrasada: "Atrasadas",
  };
  return mapa[status] || status || "Não informado";
}

function formatarMesAno(dataStr) {
  if (!dataStr) return "Sem data";
  const [ano, mes] = dataStr.split("-");
  const meses = [
    "Jan", "Fev", "Mar", "Abr", "Mai", "Jun",
    "Jul", "Ago", "Set", "Out", "Nov", "Dez"
  ];
  const idx = parseInt(mes, 10) - 1;
  return idx >= 0 && idx < 12 ? `${meses[idx]}/${ano}` : dataStr;
}

export default function RelatoriosPage() {
  const { user } = useAuth();
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [loading, setLoading] = useState(false);
  const [tasksData, setTasksData] = useState([]);
  const [hasSearched, setHasSearched] = useState(false);

  async function fetchPeriodoData() {
    if (!startDate || !endDate) {
      alert("Por favor, selecione o período de início e fim.");
      return null;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("tasks")
        .select("funcionario_nome, status, expected_time, start_date, descricao")
        .gte("start_date", startDate)
        .lte("start_date", endDate)
        .order("start_date", { ascending: true });

      if (error) throw error;

      setTasksData(data || []);
      setHasSearched(true);

      if (!data || data.length === 0) {
        alert("Nenhuma demanda encontrada para este período.");
        return [];
      }

      return data;
    } catch (error) {
      alert("Erro ao consultar dados: " + error.message);
      return null;
    } finally {
      setLoading(false);
    }
  }

  const analytics = useMemo(() => {
    if (!tasksData || tasksData.length === 0) return null;

    const total = tasksData.length;
    let concluidas = 0;
    let emAndamento = 0;
    let naoIniciadas = 0;
    let atrasadas = 0;
    let totalHoras = 0;
    let demandasComHoras = 0;

    const produtosMap = {};
    const mensalMap = {};

    tasksData.forEach((item) => {
      const horas = Number(item.expected_time) || 0;
      if (item.expected_time !== null && item.expected_time !== undefined && item.expected_time !== "") {
        totalHoras += horas;
        demandasComHoras += 1;
      }

      if (item.status === "concluida") concluidas++;
      else if (item.status === "em_andamento") emAndamento++;
      else if (item.status === "nao_iniciado") naoIniciadas++;
      else if (item.status === "atrasada") atrasadas++;

      const categoria = categorizarProduto(item.descricao);
      if (!produtosMap[categoria]) {
        produtosMap[categoria] = {
          produto: categoria,
          total: 0,
          concluidas: 0,
          emAndamento: 0,
          naoIniciadas: 0,
          horas: 0,
        };
      }
      produtosMap[categoria].total += 1;
      produtosMap[categoria].horas += horas;
      if (item.status === "concluida") produtosMap[categoria].concluidas += 1;
      else if (item.status === "em_andamento") produtosMap[categoria].emAndamento += 1;
      else if (item.status === "nao_iniciado") produtosMap[categoria].naoIniciadas += 1;

      const mesChave = item.start_date ? item.start_date.slice(0, 7) : "0000-00";
      if (!mensalMap[mesChave]) {
        mensalMap[mesChave] = {
          mesChave,
          mesLabel: formatarMesAno(item.start_date),
          total: 0,
          concluidas: 0,
          emAndamento: 0,
          naoIniciadas: 0,
          horas: 0,
        };
      }
      mensalMap[mesChave].total += 1;
      mensalMap[mesChave].horas += horas;
      if (item.status === "concluida") mensalMap[mesChave].concluidas += 1;
      else if (item.status === "em_andamento") mensalMap[mesChave].emAndamento += 1;
      else if (item.status === "nao_iniciado") mensalMap[mesChave].naoIniciadas += 1;
    });

    const produtosRanking = Object.values(produtosMap)
      .map((p) => ({
        ...p,
        percentualVolume: Number(((p.total / total) * 100).toFixed(1)),
        percentualHoras: totalHoras > 0 ? Number(((p.horas / totalHoras) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.total - a.total || b.horas - a.horas);

    const evolucaoMensal = Object.values(mensalMap)
      .sort((a, b) => a.mesChave.localeCompare(b.mesChave))
      .map((m) => ({
        ...m,
        percentualVolume: Number(((m.total / total) * 100).toFixed(1)),
      }));

    return {
      total,
      concluidas,
      emAndamento,
      naoIniciadas,
      atrasadas,
      taxaConclusao: Number(((concluidas / total) * 100).toFixed(1)),
      totalHoras,
      demandasComHoras,
      mediaHoras: demandasComHoras > 0 ? Number((totalHoras / demandasComHoras).toFixed(1)) : 0,
      produtosRanking,
      evolucaoMensal,
    };
  }, [tasksData]);

  async function exportToExcel() {
    const data = tasksData.length > 0 && hasSearched ? tasksData : await fetchPeriodoData();
    if (!data || data.length === 0) return;

    const total = data.length;
    const totalHoras = data.reduce((acc, item) => acc + (Number(item.expected_time) || 0), 0);

    const abaDemandas = data.map((item) => ({
      "Nome do Funcionário": item.funcionario_nome,
      "Status da Atividade": item.status,
      "Status Formatado": formatarStatusLabel(item.status),
      "Carga Horária (h)": item.expected_time ?? "",
      "Data de Início": item.start_date,
      "Mês de Referência": formatarMesAno(item.start_date),
      "Produto / Categoria": categorizarProduto(item.descricao),
      "Função Atribuída": item.descricao,
    }));

    const statusContagem = {
      concluida: { label: "Concluídas", qtd: 0, horas: 0 },
      em_andamento: { label: "Em Andamento", qtd: 0, horas: 0 },
      nao_iniciado: { label: "Não Iniciadas", qtd: 0, horas: 0 },
      atrasada: { label: "Atrasadas", qtd: 0, horas: 0 },
    };

    const prodMap = {};
    const mesMap = {};

    data.forEach((item) => {
      const h = Number(item.expected_time) || 0;
      if (statusContagem[item.status]) {
        statusContagem[item.status].qtd += 1;
        statusContagem[item.status].horas += h;
      }

      const cat = categorizarProduto(item.descricao);
      if (!prodMap[cat]) {
        prodMap[cat] = { produto: cat, total: 0, concluidas: 0, emAndamento: 0, naoIniciadas: 0, horas: 0 };
      }
      prodMap[cat].total += 1;
      prodMap[cat].horas += h;
      if (item.status === "concluida") prodMap[cat].concluidas += 1;
      if (item.status === "em_andamento") prodMap[cat].emAndamento += 1;
      if (item.status === "nao_iniciado") prodMap[cat].naoIniciadas += 1;

      const mKey = item.start_date ? item.start_date.slice(0, 7) : "0000-00";
      if (!mesMap[mKey]) {
        mesMap[mKey] = { mKey, mes: formatarMesAno(item.start_date), total: 0, concluidas: 0, emAndamento: 0, naoIniciadas: 0, horas: 0 };
      }
      mesMap[mKey].total += 1;
      mesMap[mKey].horas += h;
      if (item.status === "concluida") mesMap[mKey].concluidas += 1;
      if (item.status === "em_andamento") mesMap[mKey].emAndamento += 1;
      if (item.status === "nao_iniciado") mesMap[mKey].naoIniciadas += 1;
    });

    const abaStatus = [
      ...Object.values(statusContagem).map((s) => ({
        "Status Operacional": s.label,
        "Quantidade": s.qtd,
        "% do Volume": `${((s.qtd / total) * 100).toFixed(1)}%`,
        "Carga Horária (h)": s.horas,
      })),
      {
        "Status Operacional": "TOTAL NO PERÍODO",
        "Quantidade": total,
        "% do Volume": "100.0%",
        "Carga Horária (h)": totalHoras,
      },
    ];

    const abaProdutos = Object.values(prodMap)
      .sort((a, b) => b.total - a.total || b.horas - a.horas)
      .map((p) => ({
        "Produto / Tipo de Demanda": p.produto,
        "Qtd. Total": p.total,
        "% do Volume": `${((p.total / total) * 100).toFixed(1)}%`,
        "Concluídas": p.concluidas,
        "Em Andamento": p.emAndamento,
        "Não Iniciadas": p.naoIniciadas,
        "Carga Horária (h)": p.horas,
        "% das Horas": totalHoras > 0 ? `${((p.horas / totalHoras) * 100).toFixed(1)}%` : "0.0%",
      }));

    const abaMensal = Object.values(mesMap)
      .sort((a, b) => a.mKey.localeCompare(b.mKey))
      .map((m) => ({
        "Mês de Atribuição": m.mes,
        "Demandas Registradas": m.total,
        "% do Semestre/Período": `${((m.total / total) * 100).toFixed(1)}%`,
        "Concluídas": m.concluidas,
        "Em Andamento": m.emAndamento,
        "Não Iniciadas": m.naoIniciadas,
        "Carga Horária (h)": m.horas,
      }));

    const workbook = XLSX.utils.book_new();

    const wsStatus = XLSX.utils.json_to_sheet(abaStatus);
    const wsProdutos = XLSX.utils.json_to_sheet(abaProdutos);
    const wsMensal = XLSX.utils.json_to_sheet(abaMensal);
    const wsDemandas = XLSX.utils.json_to_sheet(abaDemandas);

    wsStatus["!cols"] = [{ wch: 24 }, { wch: 14 }, { wch: 14 }, { wch: 20 }];
    wsProdutos["!cols"] = [{ wch: 46 }, { wch: 12 }, { wch: 14 }, { wch: 12 }, { wch: 14 }, { wch: 14 }, { wch: 18 }, { wch: 14 }];
    wsMensal["!cols"] = [{ wch: 20 }, { wch: 22 }, { wch: 22 }, { wch: 12 }, { wch: 14 }, { wch: 14 }, { wch: 18 }];
    wsDemandas["!cols"] = [{ wch: 30 }, { wch: 18 }, { wch: 18 }, { wch: 18 }, { wch: 15 }, { wch: 18 }, { wch: 42 }, { wch: 65 }];

    XLSX.utils.book_append_sheet(workbook, wsStatus, "1_Panorama_Status");
    XLSX.utils.book_append_sheet(workbook, wsProdutos, "2_Produtos_Elaborados");
    XLSX.utils.book_append_sheet(workbook, wsMensal, "3_Evolucao_Mensal");
    XLSX.utils.book_append_sheet(workbook, wsDemandas, "Relatorio_Demandas");

    XLSX.writeFile(workbook, `Relatorio_Executivo_ChronoTask_${startDate}_a_${endDate}.xlsx`);
  }

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900 font-sans flex flex-col transition-colors duration-300 relative overflow-hidden">
      <div className="absolute right-[-5%] top-[10%] opacity-[0.03] pointer-events-none select-none hidden lg:block">
        <FileSpreadsheet className="w-[500px] h-[500px] text-[#004785] -rotate-12" />
      </div>

      <div className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 py-12 relative z-10">
        <div className="flex flex-col sm:flex-row sm:items-center gap-6 mb-10">
          <div className="w-20 h-20 rounded-2xl bg-[#eef4ff] flex items-center justify-center shrink-0 shadow-sm border border-blue-100/50">
            <FileSpreadsheet className="w-10 h-10 text-[#004785]" />
          </div>
          <div className="flex flex-col justify-center">
            <h1 className="text-3xl sm:text-4xl font-extrabold text-[#004785] tracking-tight mb-2">
              Relatórios de Produtividade
            </h1>
            <p className="text-slate-500 text-lg">
              Analise os indicadores do período ou exporte o relatório executivo completo (.xlsx)
            </p>
          </div>
        </div>

        <div className="bg-white rounded-[24px] border border-slate-200/80 shadow-sm p-6 sm:p-10 mb-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 lg:gap-12 mb-10">
            <div className="flex items-start gap-4">
              <div className="w-14 h-14 rounded-2xl bg-[#eef4ff] flex items-center justify-center shrink-0 mt-1">
                <Calendar className="w-6 h-6 text-[#004785]" />
              </div>
              <div className="flex-1">
                <label className="block text-sm font-bold text-[#004785] mb-2">
                  Data de Início do Período
                </label>
                <input
                  type="date"
                  className="w-full p-3.5 rounded-xl border border-slate-200 text-slate-600 focus:border-[#004785] focus:ring-1 focus:ring-[#004785] outline-none transition-all hover:border-slate-300"
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    setHasSearched(false);
                  }}
                />
              </div>
            </div>

            <div className="flex items-start gap-4">
              <div className="w-14 h-14 rounded-2xl bg-[#eef4ff] flex items-center justify-center shrink-0 mt-1">
                <Calendar className="w-6 h-6 text-[#004785]" />
              </div>
              <div className="flex-1">
                <label className="block text-sm font-bold text-[#004785] mb-2">
                  Data de Término do Período
                </label>
                <input
                  type="date"
                  className="w-full p-3.5 rounded-xl border border-slate-200 text-slate-600 focus:border-[#004785] focus:ring-1 focus:ring-[#004785] outline-none transition-all hover:border-slate-300"
                  value={endDate}
                  onChange={(e) => {
                    setEndDate(e.target.value);
                    setHasSearched(false);
                  }}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Button
              type="button"
              variant="outline"
              onClick={fetchPeriodoData}
              disabled={loading}
              className="w-full sm:w-auto border-[#004785] text-[#004785] hover:bg-[#eef4ff] px-8 py-7 rounded-xl font-bold text-base flex items-center justify-center gap-3 transition-all"
            >
              {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <BarChart3 className="w-5 h-5" />}
              Visualizar Indicadores
            </Button>

            <Button
              type="button"
              onClick={exportToExcel}
              disabled={loading}
              className="w-full sm:w-auto bg-[#004785] hover:bg-[#003566] text-white px-10 py-7 rounded-xl font-bold text-base flex items-center justify-center gap-4 transition-all hover:scale-[1.02] shadow-md disabled:opacity-70 disabled:hover:scale-100"
            >
              {loading ? (
                <Loader2 className="w-6 h-6 animate-spin" />
              ) : (
                <Download className="w-6 h-6" />
              )}
              {loading ? "Processando dados..." : "Exportar Relatório Completo (.xlsx)"}
              {!loading && <ArrowRight className="w-5 h-5 ml-1" />}
            </Button>
          </div>
        </div>

        {analytics && (
          <div className="space-y-8 animate-in fade-in duration-300">
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Total Demandas</span>
                  <Layers className="w-4 h-4 text-[#004785]" />
                </div>
                <p className="text-3xl font-extrabold text-[#004785]">{analytics.total}</p>
                <p className="text-xs text-slate-500 mt-1">100% do período filtrado</p>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-emerald-600">Concluídas</span>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                </div>
                <p className="text-3xl font-extrabold text-emerald-600">{analytics.concluidas}</p>
                <p className="text-xs text-slate-500 mt-1">{analytics.taxaConclusao}% de conclusão</p>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-blue-600">Em Andamento</span>
                  <Clock className="w-4 h-4 text-blue-600" />
                </div>
                <p className="text-3xl font-extrabold text-blue-600">{analytics.emAndamento}</p>
                <p className="text-xs text-slate-500 mt-1">
                  {((analytics.emAndamento / analytics.total) * 100).toFixed(1)}% em execução
                </p>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-amber-600">Não Iniciadas</span>
                  <AlertCircle className="w-4 h-4 text-amber-600" />
                </div>
                <p className="text-3xl font-extrabold text-amber-600">{analytics.naoIniciadas}</p>
                <p className="text-xs text-slate-500 mt-1">
                  {((analytics.naoIniciadas / analytics.total) * 100).toFixed(1)}% programadas
                </p>
              </div>

              <div className="col-span-2 lg:col-span-1 bg-[#004785] text-white rounded-2xl p-5 shadow-sm">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-blue-200">Esforço Total</span>
                  <TrendingUp className="w-4 h-4 text-blue-200" />
                </div>
                <p className="text-3xl font-extrabold">{analytics.totalHoras}h</p>
                <p className="text-xs text-blue-200 mt-1">Média de {analytics.mediaHoras}h / demanda</p>
              </div>
            </div>

            <div className="bg-white rounded-[24px] border border-slate-200/80 shadow-sm p-6 sm:p-8">
              <div className="mb-6">
                <h2 className="text-xl font-extrabold text-[#004785]">
                  Produtos e Entregas Mais Elaborados
                </h2>
                <p className="text-sm text-slate-500">
                  Agrupamento automático das demandas por tipo de entrega finalística
                </p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-bold uppercase text-slate-500">
                      <th className="py-3 pr-4">Produto / Tipo de Demanda</th>
                      <th className="py-3 px-3 text-center">Qtd.</th>
                      <th className="py-3 px-3 w-48">Participação</th>
                      <th className="py-3 px-3 text-center">Concl.</th>
                      <th className="py-3 px-3 text-center">And. / N.Inic.</th>
                      <th className="py-3 pl-3 text-right">Horas</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {analytics.produtosRanking.map((item) => (
                      <tr key={item.produto} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3.5 pr-4 font-semibold text-slate-800">{item.produto}</td>
                        <td className="py-3.5 px-3 text-center font-bold text-[#004785]">{item.total}</td>
                        <td className="py-3.5 px-3">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-[#004785] rounded-full"
                                style={{ width: `${item.percentualVolume}%` }}
                              />
                            </div>
                            <span className="text-xs font-semibold text-slate-600 w-11 text-right">
                              {item.percentualVolume}%
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-3 text-center text-emerald-600 font-semibold">
                          {item.concluidas}
                        </td>
                        <td className="py-3.5 px-3 text-center text-slate-500">
                          {item.emAndamento} / {item.naoIniciadas}
                        </td>
                        <td className="py-3.5 pl-3 text-right font-semibold text-slate-700">
                          {item.horas > 0 ? `${item.horas}h` : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white rounded-[24px] border border-slate-200/80 shadow-sm p-6 sm:p-8">
              <div className="mb-6">
                <h2 className="text-xl font-extrabold text-[#004785]">
                  Evolução Mensal da Entrada de Demandas
                </h2>
                <p className="text-sm text-slate-500">
                  Distribuição cronológica de demandas e horas registradas por mês de início
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {analytics.evolucaoMensal.map((mes) => (
                  <div
                    key={mes.mesChave}
                    className="rounded-2xl border border-slate-200/80 p-4 bg-[#f8fafc] flex flex-col justify-between"
                  >
                    <div className="flex items-center justify-between mb-3">
                      <span className="font-bold text-[#004785]">{mes.mesLabel}</span>
                      <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-[#eef4ff] text-[#004785]">
                        {mes.percentualVolume}%
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between mb-2">
                      <span className="text-2xl font-extrabold text-slate-800">
                        {mes.total} <span className="text-xs font-normal text-slate-500">demandas</span>
                      </span>
                      <span className="text-xs font-semibold text-slate-600">{mes.horas}h</span>
                    </div>
                    <div className="text-xs text-slate-500 pt-2 border-t border-slate-200/70 flex justify-between">
                      <span className="text-emerald-600 font-medium">{mes.concluidas} concl.</span>
                      <span>{mes.emAndamento} and.</span>
                      <span>{mes.naoIniciadas} prog.</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
