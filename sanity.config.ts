import { defineConfig } from 'sanity';
import { structureTool } from 'sanity/structure';
import { apiVersion, dataset, projectId } from './src/sanity/env';
import { schemaTypes } from './src/sanity/schemas';

// Sanity Studio 설정 - 인증된 사용자만 접근 가능
export default defineConfig({
  name: 'h-remodeling-studio',
  title: 'H Remodeling Portfolio',

  // 프로젝트 정보는 src/sanity/env.ts에서 관리
  projectId,
  dataset,
  apiVersion,

  // Base path for Sanity Studio
  basePath: '/studio',

  plugins: [
    structureTool(),
  ],

  schema: {
    types: schemaTypes,
  },

  // 인증 설정 - Sanity 계정으로만 로그인 가능
  // 기본적으로 Sanity는 프로젝트 멤버만 Studio에 접근 가능
  // 추가 보안을 위해 CORS 설정도 Sanity 대시보드에서 관리
});
