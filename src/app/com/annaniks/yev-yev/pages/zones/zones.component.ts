import { HttpClient } from '@angular/common/http';
import { AfterViewInit, Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { NzMessageService } from 'ng-zorro-antd/message';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { Zone, ZonesService } from '../../core/services/zones.service';

// Leaflet is loaded globally from angular.json "scripts"
declare const L: any;

interface City {
  id: number;
  name_hy: string;
  name_en: string;
}

/** Fallback map centers for cities that have no zones yet. */
const CITY_CENTERS: { [nameEn: string]: [number, number] } = {
  yerevan: [40.1811, 44.5136],
  gyumri: [40.7895, 43.8477],
  vanadzor: [40.8128, 44.4883],
  dilijan: [40.7406, 44.8631],
  sevan: [40.5473, 44.948],
  kapan: [39.2077, 46.4056],
  goris: [39.5111, 46.3417],
  ijevan: [40.8792, 45.1489],
  armavir: [40.155, 44.0383],
  jermuk: [39.8414, 45.6703],
};
const ARMENIA_CENTER: [number, number] = [40.15, 44.8];

const PALETTE = ['#FFF1B8', '#D6F5D6', '#D6E4FF', '#FFD8BF', '#EFDBFF', '#B5F5EC', '#FFCCC7', '#F4FFB8'];

@Component({
  selector: 'app-zones',
  templateUrl: './zones.component.html',
  styleUrls: ['./zones.component.scss']
})
export class ZonesComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('mapContainer') mapContainer: ElementRef<HTMLDivElement>;

  cities: City[] = [];
  cityId: number;
  zones: Zone[] = [];
  /** Zone being created or edited (a copy). */
  editing: Zone | null = null;
  isDrawing = false;
  isSaving = false;

  private map: any;
  private zonesLayer: any;
  private editLayer: any;
  private unsubscribe$ = new Subject<void>();

  constructor(private http: HttpClient, private zonesService: ZonesService, private message: NzMessageService) { }

  ngOnInit(): void {
    this.http.get<any>('utils/city/?limit=1000&offset=0').pipe(takeUntil(this.unsubscribe$)).subscribe((res) => {
      this.cities = res.results || res;
      if (this.cities.length) {
        this.selectCity(this.cities[0].id);
      }
    });
  }

  ngAfterViewInit(): void {
    this.map = L.map(this.mapContainer.nativeElement, { zoomControl: true }).setView(ARMENIA_CENTER, 8);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors'
    }).addTo(this.map);
    this.zonesLayer = L.layerGroup().addTo(this.map);
    this.editLayer = L.layerGroup().addTo(this.map);
    this.map.on('click', (e) => this.onMapClick(e));
    setTimeout(() => this.map.invalidateSize(), 0);
  }

  ngOnDestroy(): void {
    this.unsubscribe$.next();
    this.unsubscribe$.complete();
    if (this.map) {
      this.map.remove();
    }
  }

  // ---------- data ----------

  selectCity(cityId: number): void {
    this.cityId = cityId;
    this.cancelEdit();
    this.loadZones(true);
  }

  private loadZones(fit = false): void {
    this.zonesService.getZones(this.cityId).pipe(takeUntil(this.unsubscribe$)).subscribe((zones) => {
      this.zones = zones;
      this.renderZones();
      if (fit) {
        this.fitCity();
      }
    });
  }

  get cityName(): string {
    const city = this.cities.find((c) => c.id === this.cityId);
    return city ? city.name_hy : '';
  }

  // ---------- editing ----------

  newZone(): void {
    this.editing = {
      city: this.cityId,
      name_hy: '',
      name_ru: '',
      name_en: '',
      color: PALETTE[this.zones.length % PALETTE.length],
      sort_order: this.zones.length ? Math.max(...this.zones.map((z) => z.sort_order)) + 1 : 1,
      polygon: [],
      keywords: ''
    };
    this.isDrawing = true;
    this.renderZones();
    this.renderEdit();
  }

  editZone(zone: Zone): void {
    this.editing = { ...zone, polygon: zone.polygon.map((p) => [p[0], p[1]]) };
    this.isDrawing = false;
    this.renderZones();
    this.renderEdit();
    if (zone.polygon.length) {
      this.map.fitBounds(L.polygon(zone.polygon).getBounds(), { padding: [40, 40], maxZoom: 15 });
    }
  }

  cancelEdit(): void {
    this.editing = null;
    this.isDrawing = false;
    this.renderZones();
    this.renderEdit();
  }

  toggleDrawing(): void {
    this.isDrawing = !this.isDrawing;
  }

  undoPoint(): void {
    if (this.editing && this.editing.polygon.length) {
      this.editing.polygon.pop();
      this.renderEdit();
    }
  }

  clearPoints(): void {
    if (this.editing) {
      this.editing.polygon = [];
      this.isDrawing = true;
      this.renderEdit();
    }
  }

  onColorChange(): void {
    this.renderEdit();
  }

  save(): void {
    const zone = this.editing;
    if (!zone.name_hy || !zone.name_hy.trim()) {
      this.message.error('Լրացրեք գոտու անունը');
      return;
    }
    if (zone.polygon.length > 0 && zone.polygon.length < 3) {
      this.message.error('Սահմանը պետք է ունենա առնվազն 3 կետ');
      return;
    }
    if (!zone.polygon.length && !(zone.keywords || '').trim()) {
      this.message.error('Նկարեք սահմանը քարտեզի վրա կամ լրացրեք բանալի բառեր');
      return;
    }
    this.isSaving = true;
    this.zonesService.saveZone(zone).pipe(takeUntil(this.unsubscribe$)).subscribe(
      () => {
        this.isSaving = false;
        this.message.success('Պահպանված է');
        this.editing = null;
        this.isDrawing = false;
        this.renderEdit();
        this.loadZones();
      },
      () => {
        this.isSaving = false;
        this.message.error('Չհաջողվեց պահպանել');
      });
  }

  remove(zone: Zone): void {
    this.zonesService.deleteZone(zone).pipe(takeUntil(this.unsubscribe$)).subscribe(() => {
      this.message.success('Ջնջված է');
      if (this.editing && this.editing.id === zone.id) {
        this.cancelEdit();
      }
      this.loadZones();
    });
  }

  // ---------- map ----------

  private onMapClick(e): void {
    if (!this.editing || !this.isDrawing) {
      return;
    }
    this.editing.polygon.push([+e.latlng.lat.toFixed(6), +e.latlng.lng.toFixed(6)]);
    this.renderEdit();
  }

  private renderZones(): void {
    if (!this.zonesLayer) {
      return;
    }
    this.zonesLayer.clearLayers();
    for (const zone of this.zones) {
      if (!zone.polygon || zone.polygon.length < 3) {
        continue;
      }
      const isEdited = this.editing && this.editing.id === zone.id;
      if (isEdited) {
        continue; // drawn by renderEdit
      }
      const dimmed = !!this.editing;
      const polygon = L.polygon(zone.polygon, {
        color: this.darken(zone.color),
        weight: 2,
        fillColor: zone.color,
        fillOpacity: dimmed ? 0.25 : 0.6,
        opacity: dimmed ? 0.5 : 1,
        interactive: !this.editing
      });
      polygon.bindTooltip(zone.name_hy, { sticky: true });
      polygon.on('click', () => this.editZone(zone));
      polygon.addTo(this.zonesLayer);
    }
  }

  private renderEdit(): void {
    if (!this.editLayer) {
      return;
    }
    this.editLayer.clearLayers();
    if (!this.editing) {
      return;
    }
    const points = this.editing.polygon;
    const style = { color: '#1890ff', weight: 3, fillColor: this.editing.color, fillOpacity: 0.6, dashArray: '6 4' };
    if (points.length >= 3) {
      L.polygon(points, style).addTo(this.editLayer);
    } else if (points.length === 2) {
      L.polyline(points, style).addTo(this.editLayer);
    }
    points.forEach((point, index) => {
      const marker = L.marker(point, {
        draggable: true,
        icon: L.divIcon({ className: 'zone-vertex', iconSize: [14, 14] }),
        title: 'Քաշեք՝ տեղափոխելու համար, կրկնակի սեղմեք՝ ջնջելու համար'
      });
      marker.on('drag', (ev) => {
        const ll = ev.target.getLatLng();
        points[index] = [+ll.lat.toFixed(6), +ll.lng.toFixed(6)];
      });
      marker.on('dragend', () => this.renderEdit());
      marker.on('dblclick', (ev) => {
        L.DomEvent.stopPropagation(ev);
        points.splice(index, 1);
        this.renderEdit();
      });
      marker.addTo(this.editLayer);
    });
  }

  private fitCity(): void {
    if (!this.map) {
      return;
    }
    const withPolygon = this.zones.filter((z) => z.polygon && z.polygon.length >= 3);
    if (withPolygon.length) {
      const bounds = L.featureGroup(withPolygon.map((z) => L.polygon(z.polygon))).getBounds();
      this.map.fitBounds(bounds, { padding: [30, 30] });
      return;
    }
    const city = this.cities.find((c) => c.id === this.cityId);
    const center = city && CITY_CENTERS[(city.name_en || '').toLowerCase()];
    if (center) {
      this.map.setView(center, 13);
    } else {
      this.map.setView(ARMENIA_CENTER, 8);
    }
  }

  private darken(hex: string): string {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) {
      return '#595959';
    }
    const n = parseInt(m[1], 16);
    const f = (v: number) => Math.max(0, Math.round(v * 0.55)).toString(16).padStart(2, '0');
    return `#${f((n >> 16) & 255)}${f((n >> 8) & 255)}${f(n & 255)}`;
  }
}
