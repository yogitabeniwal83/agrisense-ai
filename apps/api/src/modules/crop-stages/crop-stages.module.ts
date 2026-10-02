import { Module } from '@nestjs/common';
import { CropStagesController } from './crop-stages.controller';
import { CropStagesService } from './crop-stages.service';

@Module({ controllers: [CropStagesController], providers: [CropStagesService] })
export class CropStagesModule {}
