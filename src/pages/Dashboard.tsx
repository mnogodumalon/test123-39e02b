import { useState, useEffect } from 'react';
import { format, startOfMonth, endOfMonth, isWithinInterval } from 'date-fns';
import { de } from 'date-fns/locale';
import { LivingAppsService, extractRecordId, createRecordUrl } from '@/services/livingAppsService';
import type { Ausgaben, Budgets, Kategorien } from '@/types/app';
import { APP_IDS } from '@/types/app';

// UI Components
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

// Icons
import { TrendingUp, TrendingDown, PlusCircle, Wallet, Target, AlertCircle, CheckCircle, Euro } from 'lucide-react';

// Charts
import { PieChart, Pie, Cell, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';

// Color mapping for categories
const CATEGORY_COLORS: Record<string, string> = {
  rot: '#ef4444',
  blau: '#3b82f6',
  gruen: '#10b981',
  gelb: '#f59e0b',
  orange: '#f97316',
  lila: '#a855f7',
  rosa: '#ec4899',
  grau: '#6b7280',
};

interface DashboardData {
  ausgaben: Ausgaben[];
  budgets: Budgets[];
  kategorien: Kategorien[];
}

interface KPI {
  title: string;
  value: string;
  trend?: 'up' | 'down' | 'neutral';
  trendValue?: string;
  icon: React.ReactNode;
  color: string;
}

export default function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  // Form state
  const [formData, setFormData] = useState({
    betrag: '',
    kategorie: '',
    beschreibung: '',
    datum: format(new Date(), 'yyyy-MM-dd'),
    zahlungsort: '',
    zahlungsmethode: 'bargeld' as const,
  });

  // Load all data
  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    try {
      setLoading(true);
      setError(null);

      const [ausgaben, budgets, kategorien] = await Promise.all([
        LivingAppsService.getAusgaben(),
        LivingAppsService.getBudgets(),
        LivingAppsService.getKategorien(),
      ]);

      setData({ ausgaben, budgets, kategorien });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fehler beim Laden der Daten');
      console.error('Error loading data:', err);
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateAusgabe(e: React.FormEvent) {
    e.preventDefault();

    if (!formData.betrag || !formData.kategorie) {
      alert('Bitte Betrag und Kategorie ausfüllen');
      return;
    }

    try {
      setSaving(true);

      // Convert datum to datetimeminute format (YYYY-MM-DDTHH:MM)
      const dateForAPI = formData.datum + 'T12:00';

      // Create applookup URL for kategorie
      const kategorieUrl = createRecordUrl(APP_IDS.KATEGORIEN, formData.kategorie);

      await LivingAppsService.createAusgabenEntry({
        betrag: parseFloat(formData.betrag),
        kategorie: kategorieUrl,
        beschreibung: formData.beschreibung,
        datum: dateForAPI,
        zahlungsort: formData.zahlungsort,
        zahlungsmethode: formData.zahlungsmethode,
      });

      // Reset form
      setFormData({
        betrag: '',
        kategorie: '',
        beschreibung: '',
        datum: format(new Date(), 'yyyy-MM-dd'),
        zahlungsort: '',
        zahlungsmethode: 'bargeld',
      });

      setDialogOpen(false);

      // Reload data
      await loadData();
    } catch (err) {
      alert('Fehler beim Speichern: ' + (err instanceof Error ? err.message : 'Unbekannter Fehler'));
      console.error('Error saving:', err);
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-600">Lade Dashboard...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center min-h-screen p-4">
        <Card className="max-w-md w-full border-red-200 bg-red-50">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-red-700">
              <AlertCircle className="h-5 w-5" />
              Fehler
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-red-600 mb-4">{error}</p>
            <Button onClick={loadData} variant="outline">
              Erneut versuchen
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!data) return null;

  // Calculate KPIs
  const currentMonth = new Date();
  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);

  // Filter current month expenses
  const currentMonthAusgaben = data.ausgaben.filter(a => {
    if (!a.fields.datum) return false;
    const date = new Date(a.fields.datum);
    return isWithinInterval(date, { start: monthStart, end: monthEnd });
  });

  // Total expenses this month
  const totalMonthExpenses = currentMonthAusgaben.reduce((sum, a) => sum + (a.fields.betrag || 0), 0);

  // Total budget this month
  const activeBudgets = data.budgets.filter(b => {
    if (!b.fields.gueltig_ab) return false;
    const start = new Date(b.fields.gueltig_ab);
    const end = b.fields.gueltig_bis ? new Date(b.fields.gueltig_bis) : new Date('2099-12-31');
    return isWithinInterval(currentMonth, { start, end }) && b.fields.zeitraum_typ === 'monatlich';
  });

  const totalMonthBudget = activeBudgets.reduce((sum, b) => sum + (b.fields.budgetbetrag || 0), 0);

  // Budget utilization
  const budgetUtilization = totalMonthBudget > 0 ? (totalMonthExpenses / totalMonthBudget) * 100 : 0;

  // Build kategorie lookup
  const kategorieMap = new Map(data.kategorien.map(k => [k.record_id, k]));

  // Expenses by category (current month)
  const expensesByCategory = currentMonthAusgaben.reduce((acc, a) => {
    const kategorieId = extractRecordId(a.fields.kategorie);
    if (!kategorieId) return acc;

    const kategorie = kategorieMap.get(kategorieId);
    if (!kategorie) return acc;

    const name = kategorie.fields.kategoriename || 'Unbekannt';
    acc[name] = (acc[name] || 0) + (a.fields.betrag || 0);
    return acc;
  }, {} as Record<string, number>);

  // Budget by category with spending
  const budgetByCategory = activeBudgets.map(b => {
    const kategorieId = extractRecordId(b.fields.kategorie);
    const kategorie = kategorieId ? kategorieMap.get(kategorieId) : null;
    const name = kategorie?.fields.kategoriename || 'Unbekannt';
    const spent = currentMonthAusgaben
      .filter(a => extractRecordId(a.fields.kategorie) === kategorieId)
      .reduce((sum, a) => sum + (a.fields.betrag || 0), 0);

    return {
      name,
      budget: b.fields.budgetbetrag || 0,
      spent,
      remaining: (b.fields.budgetbetrag || 0) - spent,
      utilization: b.fields.budgetbetrag ? (spent / b.fields.budgetbetrag) * 100 : 0,
      color: kategorie?.fields.farbe || 'grau',
    };
  });

  // Prepare chart data
  const categoryChartData = Object.entries(expensesByCategory).map(([name, value]) => ({
    name,
    value,
  }));

  // Last 6 months trend
  const last6Months = Array.from({ length: 6 }, (_, i) => {
    const date = new Date();
    date.setMonth(date.getMonth() - (5 - i));
    return {
      month: format(date, 'MMM', { locale: de }),
      start: startOfMonth(date),
      end: endOfMonth(date),
    };
  });

  const trendData = last6Months.map(({ month, start, end }) => {
    const expenses = data.ausgaben
      .filter(a => {
        if (!a.fields.datum) return false;
        const date = new Date(a.fields.datum);
        return isWithinInterval(date, { start, end });
      })
      .reduce((sum, a) => sum + (a.fields.betrag || 0), 0);

    return { month, ausgaben: expenses };
  });

  // KPIs
  const kpis: KPI[] = [
    {
      title: 'Ausgaben diesen Monat',
      value: `${totalMonthExpenses.toFixed(2)} €`,
      icon: <Euro className="h-5 w-5" />,
      color: 'bg-blue-500',
    },
    {
      title: 'Budget diesen Monat',
      value: `${totalMonthBudget.toFixed(2)} €`,
      icon: <Target className="h-5 w-5" />,
      color: 'bg-green-500',
    },
    {
      title: 'Budget-Auslastung',
      value: `${budgetUtilization.toFixed(0)}%`,
      trend: budgetUtilization > 90 ? 'down' : budgetUtilization > 70 ? 'neutral' : 'up',
      icon: <Wallet className="h-5 w-5" />,
      color: budgetUtilization > 90 ? 'bg-red-500' : budgetUtilization > 70 ? 'bg-yellow-500' : 'bg-green-500',
    },
    {
      title: 'Verbleibend',
      value: `${(totalMonthBudget - totalMonthExpenses).toFixed(2)} €`,
      trend: totalMonthBudget - totalMonthExpenses > 0 ? 'up' : 'down',
      icon: totalMonthBudget - totalMonthExpenses > 0 ? <CheckCircle className="h-5 w-5" /> : <AlertCircle className="h-5 w-5" />,
      color: totalMonthBudget - totalMonthExpenses > 0 ? 'bg-green-500' : 'bg-red-500',
    },
  ];

  return (
    <div className="min-h-screen bg-gray-50 p-4 md:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Finanzmanager Dashboard</h1>
            <p className="text-gray-500 mt-1">
              {format(currentMonth, 'MMMM yyyy', { locale: de })}
            </p>
          </div>

          {/* Main Action Button */}
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button size="lg" className="gap-2">
                <PlusCircle className="h-5 w-5" />
                Ausgabe erfassen
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle>Neue Ausgabe erfassen</DialogTitle>
                <DialogDescription>
                  Erfassen Sie eine neue Ausgabe und ordnen Sie diese einer Kategorie zu.
                </DialogDescription>
              </DialogHeader>

              <form onSubmit={handleCreateAusgabe} className="space-y-4">
                <div>
                  <Label htmlFor="betrag">Betrag (EUR) *</Label>
                  <Input
                    id="betrag"
                    type="number"
                    step="0.01"
                    placeholder="99.99"
                    value={formData.betrag}
                    onChange={(e) => setFormData({ ...formData, betrag: e.target.value })}
                    required
                  />
                </div>

                <div>
                  <Label htmlFor="kategorie">Kategorie *</Label>
                  <Select value={formData.kategorie} onValueChange={(value) => setFormData({ ...formData, kategorie: value })}>
                    <SelectTrigger>
                      <SelectValue placeholder="Kategorie wählen" />
                    </SelectTrigger>
                    <SelectContent>
                      {data.kategorien.map(k => (
                        <SelectItem key={k.record_id} value={k.record_id}>
                          <span className="flex items-center gap-2">
                            <span
                              className="w-3 h-3 rounded-full inline-block"
                              style={{ backgroundColor: CATEGORY_COLORS[k.fields.farbe || 'grau'] }}
                            />
                            {k.fields.kategoriename}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label htmlFor="datum">Datum</Label>
                  <Input
                    id="datum"
                    type="date"
                    value={formData.datum}
                    onChange={(e) => setFormData({ ...formData, datum: e.target.value })}
                  />
                </div>

                <div>
                  <Label htmlFor="beschreibung">Beschreibung</Label>
                  <Input
                    id="beschreibung"
                    placeholder="Wofür?"
                    value={formData.beschreibung}
                    onChange={(e) => setFormData({ ...formData, beschreibung: e.target.value })}
                  />
                </div>

                <div>
                  <Label htmlFor="zahlungsort">Zahlungsort</Label>
                  <Input
                    id="zahlungsort"
                    placeholder="z.B. Supermarkt"
                    value={formData.zahlungsort}
                    onChange={(e) => setFormData({ ...formData, zahlungsort: e.target.value })}
                  />
                </div>

                <div>
                  <Label htmlFor="zahlungsmethode">Zahlungsmethode</Label>
                  <Select value={formData.zahlungsmethode} onValueChange={(value: any) => setFormData({ ...formData, zahlungsmethode: value })}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="bargeld">Bargeld</SelectItem>
                      <SelectItem value="kreditkarte">Kreditkarte</SelectItem>
                      <SelectItem value="debitkarte">Debitkarte</SelectItem>
                      <SelectItem value="paypal">PayPal</SelectItem>
                      <SelectItem value="ueberweisung">Überweisung</SelectItem>
                      <SelectItem value="sonstige">Sonstige</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex gap-2 pt-4">
                  <Button type="button" variant="outline" className="flex-1" onClick={() => setDialogOpen(false)}>
                    Abbrechen
                  </Button>
                  <Button type="submit" className="flex-1" disabled={saving}>
                    {saving ? 'Speichert...' : 'Speichern'}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {kpis.map((kpi, idx) => (
            <Card key={idx}>
              <CardContent className="pt-6">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <p className="text-sm font-medium text-gray-600">{kpi.title}</p>
                    <p className="text-2xl font-bold mt-2">{kpi.value}</p>
                    {kpi.trend && (
                      <div className="flex items-center gap-1 mt-2">
                        {kpi.trend === 'up' && <TrendingUp className="h-4 w-4 text-green-600" />}
                        {kpi.trend === 'down' && <TrendingDown className="h-4 w-4 text-red-600" />}
                        {kpi.trendValue && (
                          <span className={`text-sm ${kpi.trend === 'up' ? 'text-green-600' : 'text-red-600'}`}>
                            {kpi.trendValue}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <div className={`${kpi.color} p-3 rounded-lg text-white`}>
                    {kpi.icon}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Charts Row */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Spending Trend */}
          <Card>
            <CardHeader>
              <CardTitle>Ausgaben-Trend (letzte 6 Monate)</CardTitle>
              <CardDescription>Entwicklung Ihrer monatlichen Ausgaben</CardDescription>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={300}>
                <LineChart data={trendData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="month" />
                  <YAxis />
                  <Tooltip
                    formatter={(value: number) => `${value.toFixed(2)} €`}
                    labelStyle={{ color: '#000' }}
                  />
                  <Legend />
                  <Line type="monotone" dataKey="ausgaben" name="Ausgaben" stroke="#3b82f6" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          {/* Category Distribution */}
          <Card>
            <CardHeader>
              <CardTitle>Ausgaben nach Kategorie</CardTitle>
              <CardDescription>Verteilung der Ausgaben im aktuellen Monat</CardDescription>
            </CardHeader>
            <CardContent>
              {categoryChartData.length > 0 ? (
                <ResponsiveContainer width="100%" height={300}>
                  <PieChart>
                    <Pie
                      data={categoryChartData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      outerRadius={100}
                      label={(item) => `${item.name}: ${item.value.toFixed(0)} €`}
                    >
                      {categoryChartData.map((_, index) => (
                        <Cell key={`cell-${index}`} fill={Object.values(CATEGORY_COLORS)[index % Object.values(CATEGORY_COLORS).length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value: number) => `${value.toFixed(2)} €`} />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-[300px] flex items-center justify-center text-gray-500">
                  Keine Ausgaben im aktuellen Monat
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Budget Overview */}
        <Card>
          <CardHeader>
            <CardTitle>Budget-Übersicht</CardTitle>
            <CardDescription>Aktuelle Budget-Auslastung nach Kategorie</CardDescription>
          </CardHeader>
          <CardContent>
            {budgetByCategory.length > 0 ? (
              <div className="space-y-4">
                {budgetByCategory.map((item, idx) => (
                  <div key={idx} className="space-y-2">
                    <div className="flex items-center justify-between text-sm">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-full"
                          style={{ backgroundColor: CATEGORY_COLORS[item.color] }}
                        />
                        <span className="font-medium">{item.name}</span>
                      </div>
                      <div className="flex items-center gap-4">
                        <span className="text-gray-600">
                          {item.spent.toFixed(2)} € / {item.budget.toFixed(2)} €
                        </span>
                        <Badge
                          variant={item.utilization > 90 ? 'destructive' : item.utilization > 70 ? 'default' : 'secondary'}
                        >
                          {item.utilization.toFixed(0)}%
                        </Badge>
                      </div>
                    </div>
                    <div className="h-2 bg-gray-200 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all ${
                          item.utilization > 90 ? 'bg-red-500' :
                          item.utilization > 70 ? 'bg-yellow-500' :
                          'bg-green-500'
                        }`}
                        style={{ width: `${Math.min(item.utilization, 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8 text-gray-500">
                Keine aktiven Budgets für diesen Monat definiert
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent Expenses */}
        <Card>
          <CardHeader>
            <CardTitle>Letzte Ausgaben</CardTitle>
            <CardDescription>Die 10 neuesten Ausgaben</CardDescription>
          </CardHeader>
          <CardContent>
            {currentMonthAusgaben.length > 0 ? (
              <div className="space-y-3">
                {currentMonthAusgaben
                  .sort((a, b) => new Date(b.fields.datum || '').getTime() - new Date(a.fields.datum || '').getTime())
                  .slice(0, 10)
                  .map((ausgabe) => {
                    const kategorieId = extractRecordId(ausgabe.fields.kategorie);
                    const kategorie = kategorieId ? kategorieMap.get(kategorieId) : null;

                    return (
                      <div key={ausgabe.record_id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors">
                        <div className="flex items-center gap-3 flex-1">
                          <span
                            className="w-10 h-10 rounded-lg flex items-center justify-center text-white font-bold"
                            style={{ backgroundColor: CATEGORY_COLORS[kategorie?.fields.farbe || 'grau'] }}
                          >
                            {(kategorie?.fields.kategoriename || 'U')[0].toUpperCase()}
                          </span>
                          <div className="flex-1">
                            <p className="font-medium">{ausgabe.fields.beschreibung || 'Keine Beschreibung'}</p>
                            <p className="text-sm text-gray-600">
                              {kategorie?.fields.kategoriename || 'Unbekannt'}
                              {ausgabe.fields.zahlungsort && ` • ${ausgabe.fields.zahlungsort}`}
                            </p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="font-bold text-lg">{(ausgabe.fields.betrag || 0).toFixed(2)} €</p>
                          <p className="text-sm text-gray-500">
                            {ausgabe.fields.datum && format(new Date(ausgabe.fields.datum), 'dd.MM.yyyy', { locale: de })}
                          </p>
                        </div>
                      </div>
                    );
                  })}
              </div>
            ) : (
              <div className="text-center py-8 text-gray-500">
                Keine Ausgaben im aktuellen Monat vorhanden
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
