import NodeFrame from '../../../../../src/nodes/core/NodeFrame.js';
import { MeshBasicNodeMaterial, NodeUpdateType, RenderTarget, BoxGeometry, Mesh, PerspectiveCamera, Scene } from 'three/webgpu';
import { uniform } from 'three/tsl';
import { getSharedRenderer } from '../../nodes/tsl/gpu-test-utils.js';

export default QUnit.module( 'Renderers', () => {

	QUnit.module( 'Common', () => {

		QUnit.module( 'Renderer', () => {

			QUnit.test( 'NodeFrame.update accepts optional deltaTime', ( assert ) => {

				const frame = new NodeFrame();

				frame.update( 0.5 );
				assert.strictEqual( frame.frameId, 1, 'frameId increments' );
				assert.strictEqual( frame.deltaTime, 0.5, 'deltaTime uses explicit argument' );
				assert.strictEqual( frame.time, 0.5, 'time accumulates explicit deltaTime' );

				frame.update( 0.25 );
				assert.strictEqual( frame.frameId, 2, 'frameId increments again' );
				assert.strictEqual( frame.deltaTime, 0.25, 'deltaTime updates' );
				assert.strictEqual( frame.time, 0.75, 'time accumulates' );

			} );

			QUnit.test( 'advanceFrame updates frameId, info.frame and FRAME-updated nodes between renders', async ( assert ) => {

				const renderer = await getSharedRenderer( 'webgpu' );

				if ( renderer === null || renderer.backend.isWebGPUBackend !== true ) {

					assert.ok( true, 'SKIPPED: WebGPU is not available.' );
					return;

				}

				const scene = new Scene();
				const camera = new PerspectiveCamera();
				camera.position.z = 2;

				let updateCount = 0;
				const colorUniform = uniform( 0 );
				colorUniform.updateType = NodeUpdateType.FRAME;
				colorUniform.onFrameUpdate( () => {

					updateCount ++;
					return updateCount;

				} );

				const material = new MeshBasicNodeMaterial();
				material.colorNode = colorUniform;

				const mesh = new Mesh( new BoxGeometry(), material );
				scene.add( mesh );

				const target = new RenderTarget( 4, 4 );
				renderer.setRenderTarget( target );

				renderer.render( scene, camera );
				const countAfterFirst = updateCount;

				renderer.render( scene, camera );
				assert.strictEqual( updateCount, countAfterFirst, 'same frame skips FRAME update' );

				const frameBefore = renderer.info.frame;
				const timeBefore = renderer._nodes.nodeFrame.time;
				renderer.advanceFrame( 1 / 60 );
				assert.strictEqual( renderer.info.frame, frameBefore + 1, 'info.frame advances' );
				assert.strictEqual( renderer._nodes.nodeFrame.frameId, frameBefore + 1, 'nodeFrame.frameId matches info.frame' );
				assert.ok( Math.abs( renderer._nodes.nodeFrame.deltaTime - ( 1 / 60 ) ) < 1e-9, 'deltaTime set from argument' );
				assert.ok( Math.abs( renderer._nodes.nodeFrame.time - ( timeBefore + 1 / 60 ) ) < 1e-9, 'time advances by deltaTime' );

				renderer.render( scene, camera );
				assert.strictEqual( updateCount, countAfterFirst + 1, 'FRAME-updated node runs again after advanceFrame()' );

				renderer.setRenderTarget( null );
				target.dispose();
				mesh.geometry.dispose();
				material.dispose();

			} );

		} );

	} );

} );
