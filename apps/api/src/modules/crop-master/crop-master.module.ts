import { Module } from '@nestjs/common';
import { CropMasterController } from './crop-master.controller';
import { CropMasterService } from './crop-master.service';

@Module({ controllers: [CropMasterController], providers: [CropMasterService] })
export class CropMasterModule {}
