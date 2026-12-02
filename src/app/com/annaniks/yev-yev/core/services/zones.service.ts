import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import { shareReplay, tap } from 'rxjs/operators';

/** A city district drawn on the map. polygon = [[lat, lng], ...] */
export interface Zone {
    id?: number;
    city: number;
    name_hy: string;
    name_ru?: string;
    name_en?: string;
    color: string;
    sort_order: number;
    polygon: number[][];
    keywords: string;
}

/** Zone resolved for an order by the backend (order.zone_details). */
export interface OrderZone {
    id: number;
    name_hy: string;
    color: string;
    sort_order: number;
    source: 'manual' | 'map' | 'keyword';
}

@Injectable({ providedIn: 'root' })
export class ZonesService {
    private _cache = new Map<number, Observable<Zone[]>>();

    constructor(private _httpClient: HttpClient) { }

    /** Zones of a city, cached until a zone is changed. */
    getZones(cityId: number): Observable<Zone[]> {
        if (!cityId) {
            return of([]);
        }
        if (!this._cache.has(cityId)) {
            this._cache.set(cityId, this._httpClient.get<Zone[]>(`utils/zone/?city=${cityId}`).pipe(shareReplay(1)));
        }
        return this._cache.get(cityId);
    }

    saveZone(zone: Zone): Observable<Zone> {
        const request = zone.id
            ? this._httpClient.put<Zone>(`utils/zone/${zone.id}/`, zone)
            : this._httpClient.post<Zone>(`utils/zone/`, zone);
        return request.pipe(tap(() => this._cache.delete(zone.city)));
    }

    deleteZone(zone: Zone): Observable<void> {
        return this._httpClient.delete<void>(`utils/zone/${zone.id}/`).pipe(tap(() => this._cache.delete(zone.city)));
    }

    /** Orders grouped by zone (zone order first, orders without zone last). Stable. */
    static sortByZone<T extends { zone_details?: OrderZone }>(orders: T[]): T[] {
        return orders
            .map((order, index) => ({ order, index }))
            .sort((a, b) => {
                const za = a.order.zone_details, zb = b.order.zone_details;
                const ka = za ? za.sort_order : Number.MAX_SAFE_INTEGER;
                const kb = zb ? zb.sort_order : Number.MAX_SAFE_INTEGER;
                if (ka !== kb) { return ka - kb; }
                const ia = za ? za.id : 0, ib = zb ? zb.id : 0;
                return ia !== ib ? ia - ib : a.index - b.index;
            })
            .map((x) => x.order);
    }

    /** City of the passenger's own address = the non-static side (same rule as backend passenger_side). */
    static passengerCityId(subRouteInfo): number | null {
        if (!subRouteInfo) {
            return null;
        }
        const useEnd = subRouteInfo.start_point_is_static && !subRouteInfo.end_point_is_static;
        const city = useEnd ? subRouteInfo.end_point_city : subRouteInfo.start_point_city;
        return city ? city.id : (useEnd ? subRouteInfo.end_point : subRouteInfo.start_point);
    }
}
