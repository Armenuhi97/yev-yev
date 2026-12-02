import { NgModule } from '@angular/core';
import { SharedModule } from '../../core/shared/shared.module';
import { ZonesRoutingModule } from './zones-routing.module';
import { ZonesComponent } from './zones.component';

@NgModule({
    declarations: [ZonesComponent],
    imports: [SharedModule, ZonesRoutingModule]
})
export class ZonesModule { }
